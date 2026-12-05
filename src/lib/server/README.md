# lib/server

只放**仅服务端**的代码：读取密钥、访问上游内部接口、服务端专用的格式化/校验等。

- SvelteKit 会阻止客户端代码 import `$lib/server/**`，所以这里的模块可以放心使用
  `process.env`、Node 内置模块与秘密值。
- 目前站点的服务端逻辑只有 `src/hooks.server.ts`（例如安全响应头、语言回退）；
  将来要加「只允许服务端跑」的模块，放这个目录，不要塞进 `lib/utils`。
- 客户端与预渲染页面不得依赖这里的任何导出；需要共享的纯函数放 `lib/utils`。

约定见 [`docs/project-structure.md`](../../../docs/project-structure.md)。
