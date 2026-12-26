// Runs before everything else, also on old versions of Node.js, so it sticks to old syntax.
import { existsSync, readdirSync, readFileSync } from 'fs'

var have = process.versions.node.split('.').map(Number)
if (have[0] < 22 || (have[0] === 22 && have[1] < 18)) {
  console.error(
    '\nThis needs Node.js 22.18 or later. Here is ' +
      process.version +
      '.\n需要 Node.js 22.18 以上，现在是 ' +
      process.version +
      '。\n\n  nvm install 22      or / 或者  https://nodejs.org\n',
  )
  process.exit(1)
}

// An update may need libraries that nobody has installed yet.
if (process.env.npm_lifecycle_event !== 'preinstall') {
  var missing = []
  ;['packages', 'examples', 'apps'].forEach(function (group) {
    readdirSync(group).forEach(function (name) {
      var at = group + '/' + name
      if (!existsSync(at + '/package.json')) return
      Object.keys(JSON.parse(readFileSync(at + '/package.json', 'utf8')).dependencies || {}).forEach(function (needed) {
        if (
          missing.indexOf(needed) < 0 &&
          !existsSync('node_modules/' + needed) &&
          !existsSync(at + '/node_modules/' + needed)
        )
          missing.push(needed)
      })
    })
  })
  if (missing.length) {
    console.error(
      '\nSome libraries are not installed yet (' +
        missing.slice(0, 3).join(', ') +
        (missing.length > 3 ? ' …' : '') +
        ').\n还缺 ' +
        missing.length +
        ' 个依赖。\n\n  npm install\n',
    )
    process.exit(1)
  }
}
