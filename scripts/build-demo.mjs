// Builds what needs no server into dist-demo/, for any web server or GitHub Pages: the big screen,
// the chat of the city, and the playground, with a page in front that leads to them.
//
//   npm run build:demo
import { execFileSync } from 'node:child_process'
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const out = join(root, 'dist-demo')
const build = (folder, ...args) =>
  execFileSync(
    process.execPath,
    [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn', ...args],
    {
      cwd: join(root, folder),
      stdio: 'inherit',
    },
  )

rmSync(out, { recursive: true, force: true })
mkdirSync(out)
build('apps/screen', '--mode', 'standalone')
build('examples/city', '--mode', 'standalone')
build('examples/playground')
cpSync(join(root, 'apps/screen/dist-standalone'), join(out, 'screen'), { recursive: true })
cpSync(join(root, 'examples/city/dist-standalone'), join(out, 'city'), { recursive: true })
cpSync(join(root, 'examples/playground/dist'), join(out, 'playground'), { recursive: true })
writeFileSync(
  join(out, 'index.html'),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>OpenAgentUI</title>
<meta name="description" content="A library that lets a language model draw interactive interfaces">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
:root { color-scheme: light dark }
body { max-width: 38rem; margin: 0 auto; padding: 12vh 1.25rem 3rem; font: 1rem/1.6 system-ui, "PingFang SC", "Microsoft YaHei", sans-serif }
h1 { margin: 0; font-size: 2rem }
p { margin: 0.5rem 0 2rem }
ul { margin: 0; padding: 0; list-style: none; border-top: 1px solid light-dark(#dfe4ea, #2a323c) }
a { display: block; padding: 0.9rem 0; color: inherit; text-decoration: none; border-bottom: 1px solid light-dark(#dfe4ea, #2a323c) }
a:hover strong { text-decoration: underline }
strong { display: block }
span { color: light-dark(#56616f, #9aa5b4) }
</style>
</head>
<body>
<h1>OpenAgentUI</h1>
<p>The model draws the interface. These pages run without a server and without a model: they answer a few prepared questions. 界面由模型来画。下面的页面不需要服务器和模型，可以试几个准备好的问题。</p>
<ul>
<li><a href="city/index.html"><strong>Chat · 聊天</strong><span>Answers with charts, controls and graphs</span></a></li>
<li><a href="screen/index.html"><strong>Big screen · 大屏</strong><span>A map with panels around it, which goes round by itself</span></a></li>
<li><a href="playground/index.html"><strong>Playground · 试写台</strong><span>Write a document, and use it at once</span></a></li>
</ul>
</body>
</html>
`,
)
console.log('dist-demo/')
