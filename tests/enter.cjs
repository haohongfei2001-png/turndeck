// Use only in tests that accept either a first visit or a remembered preference.
// Preference tests assert the actual state directly, without this helper.
module.exports = async entry => {
  const page=entry.page(), root=page.locator('#turndeck-root');
  await root.locator('.entry:visible,.utilities:visible').first().waitFor();
  if(await entry.isVisible())await entry.click();
  await root.locator('.utilities').waitFor();
};
