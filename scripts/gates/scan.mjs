// Regras que olham o código por AST (G5, G11, G12) e por texto (G13).
// Varre só api/src e web/src, todos os arquivos de código; a única exceção é a que define cada regra.
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const CODIGO = /\.(ts|tsx|mts|cts|js|jsx|mjs|cjs)$/

function listar(dir) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) {
      if (e.name !== 'node_modules') out.push(...listar(p))
    } else if (CODIGO.test(e.name)) out.push(p)
  }
  return out
}

const ENDERECO_FIXO = /(^|[^\w.-])(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])([^\w.-]|$)|:(4000|5173|5432)(?!\d)|(^|[^\w.-])\/tmp\//
const SUPRESSAO = /eslint-disable|@ts-ignore|@ts-expect-error|@ts-nocheck/

export function escanear(raiz) {
  // typescript vem do api/node_modules (mesma versão do tsc dos gates)
  const ts = createRequire(path.join(raiz, 'api', 'package.json'))('typescript')
  const achados = [] // { id, file, detalhe }
  const arquivos = [...listar(path.join(raiz, 'api/src')), ...listar(path.join(raiz, 'web/src'))]

  for (const abs of arquivos) {
    const rel = path.relative(raiz, abs).split(path.sep).join('/')
    const texto = fs.readFileSync(abs, 'utf8')
    const add = (id, node, detalhe) => {
      const linha = node ? ts.getLineAndCharacterOfPosition(sf, node.getStart(sf)).line + 1 : 0
      achados.push({ id, file: rel, detalhe: `${rel}:${linha} ${detalhe}` })
    }
    const sf = ts.createSourceFile(rel, texto, ts.ScriptTarget.Latest, true)
    const emConfig = rel.startsWith('api/src/config/') || rel.startsWith('web/src/config/')
    const configDoProjeto = (rel.startsWith('api/') ? 'api/src/config/' : 'web/src/config/')
    const ehConfig = rel.startsWith(configDoProjeto)

    // G13: supressões (texto, pega comentário)
    if (SUPRESSAO.test(texto)) {
      const i = texto.split('\n').findIndex((l) => SUPRESSAO.test(l))
      achados.push({ id: 'G13', file: rel, detalhe: `${rel}:${i + 1} comentário de supressão` })
    }

    const nomeLiteral = (e) => (e && ts.isStringLiteralLike(e) ? e.text : undefined)
    const ehProcess = (e) => {
      if (!e) return false
      if (ts.isParenthesizedExpression(e) || ts.isNonNullExpression(e) || ts.isAsExpression(e)) return ehProcess(e.expression)
      if (ts.isIdentifier(e)) return e.text === 'process'
      if (ts.isPropertyAccessExpression(e)) {
        return e.name.text === 'process' && ts.isIdentifier(e.expression) && ['globalThis', 'global', 'window', 'self'].includes(e.expression.text)
      }
      if (ts.isElementAccessExpression(e)) {
        return nomeLiteral(e.argumentExpression) === 'process' && ts.isIdentifier(e.expression) && ['globalThis', 'global', 'window', 'self'].includes(e.expression.text)
      }
      if (ts.isCallExpression(e) && ts.isIdentifier(e.expression) && e.expression.text === 'require') {
        const a = e.arguments[0]
        return !!a && ts.isStringLiteralLike(a) && /^(node:)?process$/.test(a.text)
      }
      return false
    }
    const ehImportMeta = (e) => {
      if (!e) return false
      if (ts.isParenthesizedExpression(e)) return ehImportMeta(e.expression)
      return ts.isMetaProperty(e) && e.keywordToken === ts.SyntaxKind.ImportKeyword
    }
    const ehFonteEnv = (e) => ehProcess(e) || ehImportMeta(e)

    const visitar = (n) => {
      if (!ehConfig) {
        // G5: process.env / import.meta.env em todas as formas de escrever
        if (ts.isPropertyAccessExpression(n) && n.name.text === 'env' && ehFonteEnv(n.expression)) {
          add('G5', n, 'acesso a env fora de config/')
        } else if (ts.isElementAccessExpression(n) && nomeLiteral(n.argumentExpression) === 'env' && ehFonteEnv(n.expression)) {
          add('G5', n, "acesso a ['env'] fora de config/")
        } else if (ts.isVariableDeclaration(n) && n.initializer && ehFonteEnv(n.initializer)) {
          // const { env } = process  |  const p = process (apelido)
          const nome = n.name
          if (ts.isObjectBindingPattern(nome)) {
            if (nome.elements.some((el) => (el.propertyName ? nomeLiteral(el.propertyName) ?? el.propertyName.getText(sf) : el.name.getText(sf)) === 'env' || el.dotDotDotToken)) {
              add('G5', n, 'destructuring de env fora de config/')
            }
          } else add('G5', n, 'apelido para process/import.meta fora de config/')
        } else if (ts.isImportDeclaration(n) && ts.isStringLiteralLike(n.moduleSpecifier) && /^(node:)?process$/.test(n.moduleSpecifier.text)) {
          // import proc from 'process' | import * as p from 'process' | import { env } from 'process'
          const nb = n.importClause?.namedBindings
          if (n.importClause?.name || (nb && ts.isNamespaceImport(nb))) {
            add('G5', n, "import do módulo 'process' fora de config/")
          } else if (nb && ts.isNamedImports(nb) && nb.elements.some((el) => (el.propertyName ?? el.name).text === 'env')) {
            add('G5', n, "import { env } de 'process' fora de config/")
          }
        } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && /^(node:)?process$/.test(nomeLiteral(n.moduleReference.expression) ?? '')) {
          add('G5', n, "import = require('process') fora de config/")
        }
      }

      // G11: endereço fixo em literal de string
      if (!emConfig && (ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n))) {
        if (!ts.isImportDeclaration(n.parent) && !ts.isExportDeclaration(n.parent) && ENDERECO_FIXO.test(n.text)) {
          add('G11', n, `endereço fixo "${n.text.slice(0, 60)}"`)
        }
      }

      // G12: PrismaClient instanciado fora do módulo único
      if (ts.isNewExpression(n)) {
        const e = n.expression
        const nome = ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : ''
        if (nome === 'PrismaClient' && rel !== 'api/src/repositories/prisma.ts') add('G12', n, 'new PrismaClient fora de repositories/prisma.ts')
      }
      ts.forEachChild(n, visitar)
    }
    visitar(sf)
  }
  return achados
}
