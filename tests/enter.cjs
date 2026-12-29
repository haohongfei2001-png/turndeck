// Use only in tests that accept either a first visit or a remembered preference.
// Preference tests assert the actual state directly, without this helper.
module.exports = async entry => {
  const page=entry.page(), root=page.locator('#turndeck-root');
  await root.locator('.entry:visible,.utilities:visible').first().waitFor();
  if(await entry.isVisible()){
    // Preference resolution may open the reader between isVisible and click.
    try {await entry.click({timeout:5200})}
    catch(error){if(!await root.locator('.utilities').isVisible()||await entry.isVisible())throw error}
  }
  await root.locator('.utilities').waitFor();
};

// Only an explicit return changes the preference. Exercise the public action.
module.exports.leave=async root=>{
  await root.locator('.more').click();
  await root.locator('.return-action').click();
  await root.locator('.entry').waitFor();
};
