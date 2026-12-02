/**
 * Read-only check: how many stored recipes still use the old single-screenshot flag
 * (`hasImage: true` with no `images` list), and whether their photo is in the bucket under the
 * id 'legacy'. Writes nothing.
 *
 *   npx sst shell --stage production -- tsx scripts/count-legacy-images.ts
 *
 * Prints counts and the ids of the affected recipes. It never prints recipe titles or text.
 * Run through `sst shell`, so Resource.Table and Resource.Images are set.
 */
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ListObjectsV2Command, S3Client } from '@aws-sdk/client-s3';
import { Resource } from 'sst';

const region = 'eu-west-1';
const dynamo = DynamoDBDocumentClient.from(new DynamoDBClient({ region }));
const s3 = new S3Client({ region });

// Every item in the table, page by page. Read-only.
const items: Record<string, unknown>[] = [];
let startKey: Record<string, unknown> | undefined;
do {
	const page = await dynamo.send(
		new ScanCommand({ TableName: Resource.Table.name, ExclusiveStartKey: startKey })
	);
	items.push(...((page.Items ?? []) as Record<string, unknown>[]));
	startKey = page.LastEvaluatedKey;
} while (startKey);

const recipes = items.filter((item) => String(item.pk).startsWith('RECIPE#') && item.sk === 'META');

let withImagesList = 0;
const legacyIds: string[] = [];
for (const item of recipes) {
	const raw = item.data;
	let recipe: Record<string, unknown>;
	try {
		recipe = typeof raw === 'string' ? JSON.parse(raw) : ((raw as Record<string, unknown>) ?? {});
	} catch {
		continue;
	}
	if (Array.isArray(recipe.images) && recipe.images.length > 0) withImagesList++;
	if (recipe.hasImage === true && !Array.isArray(recipe.images)) {
		legacyIds.push(String(recipe.id ?? String(item.pk).slice('RECIPE#'.length)));
	}
}

console.log(`Items in the table: ${items.length}`);
console.log(`Recipes: ${recipes.length}`);
console.log(`Recipes with an images list: ${withImagesList}`);
console.log(`Recipes with the old hasImage flag only: ${legacyIds.length}`);

// For each affected recipe, does its photo sit at <id>/legacy.<ext> in the bucket?
for (const id of legacyIds) {
	const listed = await s3.send(
		new ListObjectsV2Command({ Bucket: Resource.Images.name, Prefix: `${id}/legacy.` })
	);
	const keys = (listed.Contents ?? []).map((object) => object.Key);
	console.log(`  ${id}: ${keys.length ? keys.join(', ') : 'no legacy photo found'}`);
}
