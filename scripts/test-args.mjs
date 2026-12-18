/**
 * Parses CLI arguments passed after `unit` or `e2e` in `scripts/test.mjs`.
 * Strips a leading `--` separator (added by pnpm) and extracts `--skip-build`
 * in e2e mode so remaining flags forward cleanly to Playwright or Vitest.
 */
export function parseTestArgs(mode, rawArgs) {
  const args = rawArgs[0] === "--" ? rawArgs.slice(1) : [...rawArgs];
  if (mode !== "e2e") {
    return { skipBuild: false, forwardedArgs: args };
  }

  let skipBuild = false;
  const forwardedArgs = [];
  for (const arg of args) {
    if (arg === "--skip-build") {
      skipBuild = true;
    } else {
      forwardedArgs.push(arg);
    }
  }
  return { skipBuild, forwardedArgs };
}
