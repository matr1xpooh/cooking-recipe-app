import { beforeEach, describe, expect, it } from 'vitest';
import { mockClient } from 'aws-sdk-client-mock';
import {
	AdminCreateUserCommand,
	AdminDeleteUserCommand,
	AdminSetUserPasswordCommand,
	CognitoIdentityProviderClient
} from '@aws-sdk/client-cognito-identity-provider';
import { createFriendAccount } from './cognito-admin';

const cognito = mockClient(CognitoIdentityProviderClient);
const POOL = 'eu-west-1_pool';

function awsError(name: string): Error {
	const error = new Error(name);
	error.name = name;
	return error;
}

beforeEach(() => {
	cognito.reset();
	cognito.on(AdminCreateUserCommand).resolves({});
	cognito.on(AdminSetUserPasswordCommand).resolves({});
	cognito.on(AdminDeleteUserCommand).resolves({});
});

describe('createFriendAccount', () => {
	it('creates the account silently, then sets the chosen password as permanent', async () => {
		expect(await createFriendAccount(POOL, 'friend@example.test', 'correct-horse-1')).toBe(
			'created'
		);

		const create = cognito.commandCalls(AdminCreateUserCommand)[0].args[0].input;
		expect(create).toMatchObject({
			UserPoolId: POOL,
			Username: 'friend@example.test',
			MessageAction: 'SUPPRESS',
			UserAttributes: [
				{ Name: 'email', Value: 'friend@example.test' },
				{ Name: 'email_verified', Value: 'true' }
			]
		});
		const password = cognito.commandCalls(AdminSetUserPasswordCommand)[0].args[0].input;
		expect(password).toMatchObject({
			UserPoolId: POOL,
			Username: 'friend@example.test',
			Password: 'correct-horse-1',
			Permanent: true
		});
		expect(cognito.commandCalls(AdminDeleteUserCommand)).toHaveLength(0);
	});

	it('reports an email that already has an account, and sets nothing', async () => {
		cognito.on(AdminCreateUserCommand).rejects(awsError('UsernameExistsException'));

		expect(await createFriendAccount(POOL, 'known@example.test', 'correct-horse-1')).toBe('exists');
		expect(cognito.commandCalls(AdminSetUserPasswordCommand)).toHaveLength(0);
	});

	it('removes the half-made account when the password is refused, so the link can be tried again', async () => {
		cognito.on(AdminSetUserPasswordCommand).rejects(awsError('InvalidPasswordException'));

		expect(await createFriendAccount(POOL, 'friend@example.test', 'short')).toBe('weak');
		expect(cognito.commandCalls(AdminDeleteUserCommand)[0].args[0].input).toMatchObject({
			UserPoolId: POOL,
			Username: 'friend@example.test'
		});
	});

	it('reports other Cognito failures as failed, and removes a half-made account', async () => {
		cognito.on(AdminSetUserPasswordCommand).rejects(awsError('InternalErrorException'));

		expect(await createFriendAccount(POOL, 'friend@example.test', 'correct-horse-1')).toBe(
			'failed'
		);
		expect(cognito.commandCalls(AdminDeleteUserCommand)).toHaveLength(1);
	});

	it('reports a failure to create the account, and creates nothing to remove', async () => {
		cognito.on(AdminCreateUserCommand).rejects(awsError('InternalErrorException'));

		expect(await createFriendAccount(POOL, 'friend@example.test', 'correct-horse-1')).toBe(
			'failed'
		);
		expect(cognito.commandCalls(AdminSetUserPasswordCommand)).toHaveLength(0);
		expect(cognito.commandCalls(AdminDeleteUserCommand)).toHaveLength(0);
	});
});
