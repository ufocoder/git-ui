import test from 'node:test';
import assert from 'node:assert/strict';
import { setupIdentityChanges } from '../src/lib/setup-identity.ts';

test('setup preserves inherited identity and unrelated Git settings', () => {
 const settings = {values:{'commit.gpgsign':'true'},effective:{'user.name':'Alice','user.email':'alice@example.com'}};
 assert.deepEqual(setupIdentityChanges(settings,'Alice','alice@example.com'),[]);
 assert.deepEqual(setupIdentityChanges(settings,' Bob ','alice@example.com'),[{key:'user.name',value:'Bob'}]);
 assert.equal(settings.values['commit.gpgsign'],'true');
});
test('explicitly clearing a configured identity removes only that setting', () => {
 const settings={values:{'user.name':'Alice','user.email':'alice@example.com'},effective:{'user.name':'Alice','user.email':'alice@example.com'}};
 assert.deepEqual(setupIdentityChanges(settings,'','alice@example.com'),[{key:'user.name',value:null}]);
});
