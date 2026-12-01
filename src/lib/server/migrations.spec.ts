import { describe, it, expect, beforeEach } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import { ConditionalCheckFailedException, DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
	DeleteCommand,
	DynamoDBDocumentClient,
	PutCommand,
	QueryCommand
} from '@aws-sdk/lib-dynamodb';
import {
	appliedIds,
	applyPending,
	checkList,
	pendingFrom,
	rollbackTo,
	type Migration,
	type MigrationContext
} from './migrations';

/**
 * The migration runner against an in-memory stand-in for the table. It answers only the calls
 * the runner makes, so these tests check the runner's logic, not DynamoDB itself.
 */

type Item = Record<string, unknown>;

/** A fresh context over an empty in-memory table, plus the log of what the migrations did. */
function makeContext() {
	const items = new Map<string, Item>();
	const key = (pk: unknown, sk: unknown) => `${pk}|${sk}`;

	const dynamo = mockClient(DynamoDBDocumentClient);
	dynamo.reset();
	dynamo.on(QueryCommand).callsFake((input) => {
		const pk = (input.ExpressionAttributeValues as Record<string, unknown>)[':pk'];
		const matching = [...items.values()]
			.filter((item) => item.pk === pk)
			.sort((a, b) => String(a.sk).localeCompare(String(b.sk)));
		return { Items: matching.map((item) => ({ ...item })) };
	});
	dynamo.on(PutCommand).callsFake((input) => {
		const item = input.Item as Item;
		const id = key(item.pk, item.sk);
		if (input.ConditionExpression?.includes('attribute_not_exists') && items.has(id)) {
			throw new ConditionalCheckFailedException({ message: 'exists', $metadata: {} });
		}
		items.set(id, { ...item });
		return {};
	});
	dynamo.on(DeleteCommand).callsFake((input) => {
		const k = input.Key as Item;
		items.delete(key(k.pk, k.sk));
		return {};
	});

	const ctx: MigrationContext = {
		dynamo: DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'eu-west-1' })),
		table: 'test-table'
	};
	return { ctx, items };
}

/** A migration that logs its name and can be made to fail. */
function migration(id: string, log: string[], options: { failUp?: boolean } = {}): Migration {
	return {
		id,
		up: async () => {
			if (options.failUp) throw new Error(`${id} failed`);
			log.push(`up ${id}`);
		},
		down: async () => {
			log.push(`down ${id}`);
		}
	};
}

describe('applyPending', () => {
	let log: string[];
	let ctx: MigrationContext;
	let items: Map<string, Item>;

	beforeEach(() => {
		log = [];
		({ ctx, items } = makeContext());
	});

	it('applies every migration once, in order, and records each one', async () => {
		const list = [migration('0001-a', log), migration('0002-b', log)];
		expect(await applyPending(ctx, list)).toEqual(['0001-a', '0002-b']);
		expect(log).toEqual(['up 0001-a', 'up 0002-b']);
		expect(await appliedIds(ctx)).toEqual(['0001-a', '0002-b']);
		expect(items.has('MIGRATIONS|APPLIED#0001-a')).toBe(true);
	});

	it('applies nothing when run again', async () => {
		const list = [migration('0001-a', log)];
		await applyPending(ctx, list);
		log.length = 0;
		expect(await applyPending(ctx, list)).toEqual([]);
		expect(log).toEqual([]);
	});

	it('applies only the new migrations after an earlier run', async () => {
		await applyPending(ctx, [migration('0001-a', log)]);
		log.length = 0;
		const list = [migration('0001-a', log), migration('0002-b', log)];
		expect(await applyPending(ctx, list)).toEqual(['0002-b']);
		expect(log).toEqual(['up 0002-b']);
	});

	it('stops at a failing migration and does not record it', async () => {
		const list = [
			migration('0001-a', log),
			migration('0002-b', log, { failUp: true }),
			migration('0003-c', log)
		];
		await expect(applyPending(ctx, list)).rejects.toThrow('0002-b failed');
		expect(await appliedIds(ctx)).toEqual(['0001-a']);
		expect(log).toEqual(['up 0001-a']);
	});
});

describe('rollbackTo', () => {
	let log: string[];
	let ctx: MigrationContext;
	const list = () => [migration('0001-a', log), migration('0002-b', log), migration('0003-c', log)];

	beforeEach(async () => {
		log = [];
		({ ctx } = makeContext());
		await applyPending(ctx, list());
		log.length = 0;
	});

	it('undoes the migrations after the target, newest first, and keeps the target', async () => {
		expect(await rollbackTo(ctx, '0001-a', list())).toEqual(['0003-c', '0002-b']);
		expect(log).toEqual(['down 0003-c', 'down 0002-b']);
		expect(await appliedIds(ctx)).toEqual(['0001-a']);
	});

	it('undoes everything for a null target', async () => {
		expect(await rollbackTo(ctx, null, list())).toEqual(['0003-c', '0002-b', '0001-a']);
		expect(await appliedIds(ctx)).toEqual([]);
	});

	it('can be applied again after a rollback', async () => {
		await rollbackTo(ctx, '0001-a', list());
		log.length = 0;
		expect(await applyPending(ctx, list())).toEqual(['0002-b', '0003-c']);
		expect(log).toEqual(['up 0002-b', 'up 0003-c']);
	});

	it('refuses a target that was never applied', async () => {
		await expect(rollbackTo(ctx, '0009-z', list())).rejects.toThrow('not applied');
		expect(await appliedIds(ctx)).toEqual(['0001-a', '0002-b', '0003-c']);
	});
});

describe('the list checks', () => {
	const log: string[] = [];

	it('accepts sorted, unique, numbered ids', () => {
		expect(() => checkList([migration('0001-a', log), migration('0002-b', log)])).not.toThrow();
	});

	it('rejects a malformed id', () => {
		expect(() => checkList([migration('add-tags', log)])).toThrow('bad migration id');
	});

	it('rejects a duplicate id', () => {
		expect(() => checkList([migration('0001-a', log), migration('0001-a', log)])).toThrow(
			'duplicate migration id'
		);
	});

	it('rejects ids out of order', () => {
		expect(() => checkList([migration('0002-b', log), migration('0001-a', log)])).toThrow(
			'out of order'
		);
	});

	it('stops when an applied migration is missing from the list', () => {
		const list = [migration('0002-b', log)];
		expect(() => pendingFrom(list, ['0001-a'])).toThrow('not at position 0');
	});

	it('returns only the migrations after the applied ones', () => {
		const list = [migration('0001-a', log), migration('0002-b', log)];
		expect(pendingFrom(list, ['0001-a']).map((m) => m.id)).toEqual(['0002-b']);
	});
});
