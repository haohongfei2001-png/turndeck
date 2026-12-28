'use strict';
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
// preview.command also supports another locally installed testing build on macOS.
module.exports=function browserPath() {
  if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
  if (process.platform !== 'darwin' || fs.existsSync(chromium.executablePath())) return undefined;
  const cache = path.join(require('node:os').homedir(), 'Library/Caches/ms-playwright');
  if (!fs.existsSync(cache)) return undefined;
  return fs.readdirSync(cache).filter(name => /^chromium-\d+$/.test(name))
    .sort((a,b) => Number(b.slice(9)) - Number(a.slice(9)))
    .map(name => path.join(cache, name, process.arch === 'arm64' ? 'chrome-mac-arm64' : 'chrome-mac-x64',
      'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing'))
    .find(file => fs.existsSync(file));
};
