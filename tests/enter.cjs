// Use only in tests that accept either a first visit or a remembered preference.
// Preference tests assert the actual state directly, without this helper.
module.exports = async entry => {
  const page=entry.page(), root=page.locator('#turndeck-root');
  await root.locator('.entry:visible,.utilities:visible').first().waitFor();
  const active=root.locator('.utilities');
  if(await entry.isVisible()){
    // A late preference can open the reader between isVisible() and click().
    // Accept only that exact transition. Never repeat a click on the toggle.
    try{await entry.click()}
    catch(error){
      if(error.name!=='TimeoutError'||await entry.isVisible()||!await active.isVisible())throw error;
    }
  }
  await active.waitFor();
};
