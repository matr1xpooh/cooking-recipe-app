import {
	DeleteCommand,
	PutCommand,
	QueryCommand,
	type DynamoDBDocumentClient
} from '@aws-sdk/lib-dynamodb';

/**
 * Data migrations for the recipe table. Each one changes stored items and can be undone, in the
 * order the list gives. Applied migrations are recorded in the same table, one item each:
 *   MIGRATIONS / APPLIED#<id>   appliedAt
 *
 * Rules, so that a code rollback never needs a data rollback:
 *   - A release only adds: new fields, items and indexes. Removing or reinterpreting data is a
 *     later release, once no code reads the old form.
 *   - Never change or reuse an id once it has been released. Ids are numbered: 0001-name.
 *   - up must be safe to run twice; down must undo exactly what up did.
 *
 * DynamoDB has no transactions across a migration's steps, so a migration that fails part way
 * can leave some items changed. It is then stopped, and not recorded as applied.
 */

export interface MigrationContext {
	dynamo: DynamoDBDocumentClient;
	table: string;
}

export interface Migration {
	/** Ordered id such as 0001-add-tags-field. */
	id: string;
	/** Applies the change. Safe to run twice in a row. */
	up(ctx: MigrationContext): Promise<void>;
	/** Undoes what up did. */
	down(ctx: MigrationContext): Promise<void>;
}

/** The migrations, oldest first. Add new ones at the end. */
export const migrations: Migration[] = [];

const PARTITION = 'MIGRATIONS';
const APPLIED_PREFIX = 'APPLIED#';
const ID_PATTERN = /^\d{4}-[a-z0-9-]+$/;

/** Throws unless the list has valid, unique, sorted ids. */
export function checkList(list: Migration[]): void {
	const seen = new Set<string>();
	let previous = '';
	for (const migration of list) {
		if (!ID_PATTERN.test(migration.id)) throw new Error(`bad migration id ${migration.id}`);
		if (seen.has(migration.id)) throw new Error(`duplicate migration id ${migration.id}`);
		if (migration.id <= previous) throw new Error(`migration ${migration.id} is out of order`);
		seen.add(migration.id);
		previous = migration.id;
	}
}

/** The ids recorded as applied, oldest first. */
export async function appliedIds(ctx: MigrationContext): Promise<string[]> {
	const ids: string[] = [];
	let startKey: Record<string, unknown> | undefined;
	do {
		const page = await ctx.dynamo.send(
			new QueryCommand({
				TableName: ctx.table,
				KeyConditionExpression: 'pk = :pk',
				ExpressionAttributeValues: { ':pk': PARTITION },
				ExclusiveStartKey: startKey
			})
		);
		for (const item of page.Items ?? []) {
			ids.push(String(item.sk).slice(APPLIED_PREFIX.length));
		}
		startKey = page.LastEvaluatedKey;
	} while (startKey);
	return ids;
}

/**
 * The migrations not yet applied. The applied ones must be the first of the list, in order: a
 * recorded id that is missing from the list, or out of place, stops the run.
 */
export function pendingFrom(list: Migration[], applied: string[]): Migration[] {
	applied.forEach((id, position) => {
		if (list[position]?.id !== id) {
			throw new Error(`applied migration ${id} is not at position ${position} in the list`);
		}
	});
	return list.slice(applied.length);
}

/** Applies every pending migration, in order. Returns the ids applied now. */
export async function applyPending(
	ctx: MigrationContext,
	list: Migration[] = migrations
): Promise<string[]> {
	checkList(list);
	const todo = pendingFrom(list, await appliedIds(ctx));
	const done: string[] = [];
	for (const migration of todo) {
		await migration.up(ctx);
		await ctx.dynamo.send(
			new PutCommand({
				TableName: ctx.table,
				Item: {
					pk: PARTITION,
					sk: APPLIED_PREFIX + migration.id,
					appliedAt: new Date().toISOString()
				},
				ConditionExpression: 'attribute_not_exists(sk)'
			})
		);
		done.push(migration.id);
	}
	return done;
}

/**
 * Undoes applied migrations newest first, until only those up to and including targetId remain.
 * A null target undoes all of them. Returns the ids undone, newest first.
 */
export async function rollbackTo(
	ctx: MigrationContext,
	targetId: string | null,
	list: Migration[] = migrations
): Promise<string[]> {
	checkList(list);
	const applied = await appliedIds(ctx);
	pendingFrom(list, applied); // checks the applied ids against the list
	if (targetId !== null && !applied.includes(targetId)) {
		throw new Error(`${targetId} is not applied, so there is nothing to roll back to`);
	}
	const undo = applied.filter((id) => targetId === null || id > targetId).reverse();
	for (const id of undo) {
		const migration = list.find((m) => m.id === id);
		if (!migration) throw new Error(`no code for applied migration ${id}`);
		await migration.down(ctx);
		await ctx.dynamo.send(
			new DeleteCommand({
				TableName: ctx.table,
				Key: { pk: PARTITION, sk: APPLIED_PREFIX + id }
			})
		);
	}
	return undo;
}
