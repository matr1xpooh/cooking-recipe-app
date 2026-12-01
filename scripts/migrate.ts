/**
 * Runs the data migrations against the recipe table (src/lib/server/migrations.ts):
 *
 *   npx sst shell --stage production -- tsx scripts/migrate.ts up
 *   npx sst shell --stage production -- tsx scripts/migrate.ts rollback <id | none>
 *
 * up applies every pending migration, in order. rollback undoes the applied ones after <id>,
 * keeping <id> applied; "none" undoes them all. Run through `sst shell`, so Resource.Table is set.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { Resource } from 'sst';
import { applyPending, migrations, rollbackTo } from '../src/lib/server/migrations.ts';

const [action, target] = process.argv.slice(2);
const ctx = {
	table: Resource.Table.name,
	dynamo: DynamoDBDocumentClient.from(new DynamoDBClient({ region: 'eu-west-1' }))
};

if (action === 'up') {
	const done = await applyPending(ctx, migrations);
	console.log(done.length ? `Applied: ${done.join(', ')}` : 'Nothing to apply.');
} else if (action === 'rollback' && target) {
	const undone = await rollbackTo(ctx, target === 'none' ? null : target, migrations);
	console.log(undone.length ? `Undone, newest first: ${undone.join(', ')}` : 'Nothing to undo.');
} else {
	throw new Error('Usage: tsx scripts/migrate.ts up | rollback <id | none>');
}
