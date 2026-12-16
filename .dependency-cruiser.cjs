// Regras de dependência do Balcão (G4, G6, G7, G8, G9). Rodado de gates.sh, da raiz do repo,
// uma vez por projeto (api e web), sempre com tsPreCompilationDeps: imports só de tipo contam.
/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'G4-http-prisma',
      comment: 'api/src/http não importa @prisma/client',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: '(^|node_modules/)(@prisma/client|\\.prisma/client)(/|$)' },
    },
    {
      name: 'G4-http-repositories',
      comment: 'api/src/http não importa api/src/repositories',
      severity: 'error',
      from: { path: '^api/src/http/' },
      to: { path: '^api/src/repositories/' },
    },
    {
      name: 'G6-services-framework',
      comment: 'api/src/services não importa express nem multer (nem os tipos deles)',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: '(^|node_modules/)(@types/)?(express|multer|express-serve-static-core)(/|$)' },
    },
    {
      name: 'G6-services-http',
      comment: 'api/src/services não importa api/src/http',
      severity: 'error',
      from: { path: '^api/src/services/' },
      to: { path: '^api/src/http/' },
    },
    {
      name: 'G7-openai',
      comment: 'openai só em api/src/integrations',
      severity: 'error',
      from: { pathNot: '^api/src/integrations/' },
      to: { path: '(^|node_modules/)(@types/)?openai(/|$)' },
    },
    {
      name: 'G8-web-importa-api',
      comment: 'web não importa nada de api/',
      severity: 'error',
      from: { path: '^web/' },
      to: { path: '^api/' },
    },
    {
      name: 'G9-circular',
      comment: 'sem import circular',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
  ],
  options: {
    tsPreCompilationDeps: true,
    doNotFollow: { path: 'node_modules' },
  },
}
