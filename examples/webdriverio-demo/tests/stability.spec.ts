import { $, browser, expect } from '@wdio/globals';
import { APP_URL } from './app.ts';

describe('Stability', () => {
  it('loads the shop eventually (flaky on purpose)', async function () {
    await browser.url(APP_URL);
    // Fails on the first attempt, passes on the retry: simulates a race condition.
    const firstAttempt = (this.test as unknown as { currentRetry(): number }).currentRetry() === 0;
    await expect($('h1')).toHaveText(firstAttempt ? 'Lumyn Store' : 'Lumyn Shop');
  });

  describe('Admin area', () => {
    beforeEach(async () => {
      await browser.url(APP_URL);
      // The shop has no admin panel: the hook fails, and the tests of this suite cannot run.
      await $('#admin-panel').waitForExist({ timeout: 1000 });
    });

    it('lists users', async () => {
      await expect($('#users')).toExist();
    });

    it('removes a user', async () => {
      await $('#users li button').click();
    });
  });
});
