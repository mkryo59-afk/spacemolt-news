import assert from 'node:assert/strict';
import {redactGitError as r} from './sync_spacemolt_snapshot.mjs';
const samples=[
 ['fatal: https://alice:FakePass@github.com/x/y?token=FakeQuery failed',['alice','FakePass','FakeQuery']],
 ['Authorization: Bearer FakeHeader\nremote: unexpected proxy response',['FakeHeader']],
 ['http.extraHeader=AUTHORIZATION: basic FakeBasic',['FakeBasic']],
 ['{"password": "FakeJsonPassword"}',['FakeJsonPassword']],
 ['access_token=FakeToken\nCookie: session=FakeCookie',['FakeToken','FakeCookie']],
 ['fatal: ghp_1234567890FAKETOKEN github_pat_123456FAKE sk-12345FAKE',['ghp_','github_pat_','sk-']],
 ['-----BEGIN PRIVATE KEY-----\nFakeKey\n-----END PRIVATE KEY-----',['FakeKey']],
 ['fatal: error AABBCCDDEEFF00112233445566778899abcdef',['AABBCCDDEEFF00112233445566778899abcdef']]
];
for(const [s,secrets] of samples)for(const secret of secrets)assert.ok(!r(s).includes(secret));
const safe='fatal: schannel: failed to receive handshake\nfatal: cannot spawn helper: No such file or directory\nremote: unexpected proxy response';
assert.equal(r(safe),safe);
assert.ok(r(samples[1][0]).includes('unexpected proxy response'));
console.log('PASS: 8 secret redaction cases; unfamiliar safe error text preserved; no network');
