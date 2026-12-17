#!/usr/bin/env node
// Orquestra os gates. Cada verificação roda até o fim; no final sai uma linha por violação.
// Uso: node scripts/gates/run.mjs [--only G1,G2,...]
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { escanear } from './scan.mjs'

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const TODAS = ['G1', 'G2', 'G3', 'G4', 'G5', 'G6', 'G7', 'G8', 'G9', 'G10', 'G11', 'G12', 'G13']

const args = process.argv.slice(2)
let selecionadas = new Set(TODAS)
const iOnly = args.indexOf('--only')
if (iOnly >= 0) {
  selecionadas = new Set((args[iOnly + 1] ?? '').split(',').map((s) => s.trim().toUpperCase()).filter(Boolean))
  const invalidas = [...selecionadas].filter((s) => !TODAS.includes(s))
  if (invalidas.length || selecionadas.size === 0) {
    console.error(`gates: regra desconhecida em --only: ${invalidas.join(',') || '(vazio)'}. Válidas: ${TODAS.join(',')}`)
    process.exit(2)
  }
} else if (args.length) {
  console.error('Uso: ./scripts/gates.sh [--only G1,G2,...]')
  process.exit(2)
}

const rel = (abs) => path.relative(RAIZ, abs).split(path.sep).join('/')
const noRepo = (cwd, arq) => rel(path.resolve(RAIZ, cwd, arq))

function rodar(cmd, argv, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, argv, { cwd: path.join(RAIZ, cwd), env: { ...process.env, FORCE_COLOR: '0', NO_COLOR: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    p.stdout.on('data', (d) => (stdout += d))
    p.stderr.on('data', (d) => (stderr += d))
    p.on('error', (e) => resolve({ code: 127, stdout, stderr: stderr + String(e) }))
    p.on('close', (code) => resolve({ code: code ?? 1, stdout, stderr }))
  })
}

// Dependências: o clone novo pode ainda não ter node_modules (ex.: hook antes da subida).
for (const pasta of ['api', 'web']) {
  if (!fs.existsSync(path.join(RAIZ, pasta, 'node_modules'))) {
    console.error(`gates: ${pasta}/node_modules ausente, rodando npm ci...`)
    spawnSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: path.join(RAIZ, pasta), stdio: 'inherit' })
  }
}

const bin = (pasta, nome) => path.join(RAIZ, pasta, 'node_modules', '.bin', nome)
const quer = (...ids) => ids.some((i) => selecionadas.has(i))
const aviso = (r) => (r.stdout + r.stderr).trim().split('\n').slice(0, 25).join('\n')

// Cada job devolve { titulo, violacoes: [{id,file,extra?}], saida }
const jobs = []

// G1: tsc --noEmit em api e web
if (quer('G1')) {
  for (const pasta of ['api', 'web']) {
    jobs.push(async () => {
      const r = await rodar(bin(pasta, 'tsc'), ['--noEmit', '--pretty', 'false'], pasta)
      const v = []
      for (const l of (r.stdout + r.stderr).split('\n')) {
        const m = l.match(/^(.+?)\((\d+),(\d+)\): error TS\d+/)
        if (m) v.push({ id: 'G1', file: noRepo(pasta, m[1]) })
      }
      if (r.code !== 0 && v.length === 0) v.push({ id: 'G1', file: `${pasta}/tsconfig.json` })
      return { titulo: `G1 tipos (${pasta}): tsc --noEmit`, violacoes: v, saida: r.code ? aviso(r) : '' }
    })
  }
}

// G2: eslint (typescript-eslint) com --max-warnings 0
if (quer('G2')) {
  const alvos = { api: ['src', 'prisma', 'test'], web: ['src'] }
  for (const pasta of ['api', 'web']) {
    jobs.push(async () => {
      const r = await rodar(bin(pasta, 'eslint'), [...alvos[pasta], '--max-warnings', '0', '-f', 'json'], pasta)
      const v = []
      let linhas = ''
      try {
        for (const f of JSON.parse(r.stdout)) {
          if (f.messages.length) {
            v.push({ id: 'G2', file: rel(f.filePath) })
            for (const m of f.messages.slice(0, 5)) linhas += `${rel(f.filePath)}:${m.line} ${m.ruleId ?? 'erro'}: ${m.message}\n`
          }
        }
      } catch {
        // saída não é JSON: o eslint quebrou (config inválida etc.)
      }
      if (r.code !== 0 && v.length === 0) v.push({ id: 'G2', file: `${pasta}/eslint.config.mjs` })
      return { titulo: `G2 lint (${pasta}): eslint --max-warnings 0`, violacoes: v, saida: r.code ? linhas || aviso(r) : '' }
    })
  }
}

// G3: vitest run (api/src/**/*.test.ts), atribui a falha ao arquivo de teste
if (quer('G3')) {
  jobs.push(async () => {
    const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gates-vitest-')), 'resultado.json')
    const r = await rodar(bin('api', 'vitest'), ['run', '--reporter=json', `--outputFile=${tmp}`], 'api')
    const v = []
    let linhas = ''
    try {
      const j = JSON.parse(fs.readFileSync(tmp, 'utf8'))
      for (const t of j.testResults ?? []) {
        if (t.status !== 'passed') {
          v.push({ id: 'G3', file: rel(t.name) })
          const falhas = (t.assertionResults ?? []).filter((a) => a.status === 'failed').map((a) => a.fullName)
          linhas += `${rel(t.name)}: ${falhas.join('; ') || t.message?.split('\n')[0] || 'falhou ao carregar'}\n`
        }
      }
    } catch {
      // sem JSON: vitest não chegou a rodar
    }
    fs.rmSync(path.dirname(tmp), { recursive: true, force: true })
    if (r.code !== 0 && v.length === 0) v.push({ id: 'G3', file: 'api/vitest.config.mts' })
    return { titulo: 'G3 testes unitários: vitest run (api)', violacoes: v, saida: r.code ? linhas || aviso(r) : '' }
  })
}

// G4, G6, G7, G8, G9: dependency-cruiser (tsPreCompilationDeps: imports só de tipo contam)
if (quer('G4', 'G6', 'G7', 'G8', 'G9')) {
  for (const pasta of ['api', 'web']) {
    jobs.push(async () => {
      const r = await rodar(
        bin('api', 'depcruise'),
        ['--config', '.dependency-cruiser.cjs', '--ts-config', `${pasta}/tsconfig.json`, '--output-type', 'json', `${pasta}/src`],
        '.',
      )
      const v = []
      let linhas = ''
      try {
        for (const x of JSON.parse(r.stdout).summary.violations) {
          const id = x.rule.name.split('-')[0]
          const arquivos = id === 'G9' ? [x.from, ...(x.cycle ?? []).map((c) => c.name)] : [x.from]
          for (const f of arquivos) v.push({ id, file: f })
          linhas += `${x.rule.name}: ${x.from} -> ${x.to}\n`
        }
      } catch {
        if (r.code !== 0) for (const id of ['G4', 'G6', 'G7', 'G8', 'G9']) v.push({ id, file: '.dependency-cruiser.cjs' })
      }
      return { titulo: `G4/G6/G7/G8/G9 dependências (${pasta}): dependency-cruiser`, violacoes: v, saida: linhas || (r.code && !v.length ? aviso(r) : '') }
    })
  }
}

// G5, G11, G12, G13: varredura por AST/texto em api/src e web/src
if (quer('G5', 'G11', 'G12', 'G13')) {
  jobs.push(async () => {
    const achados = escanear(RAIZ)
    return {
      titulo: 'G5/G11/G12/G13 varredura de código (env, endereço fixo, PrismaClient, supressões)',
      violacoes: achados.map((a) => ({ id: a.id, file: a.file })),
      saida: achados.map((a) => `${a.id} ${a.detalhe}`).join('\n'),
    }
  })
}

// G10: knip (arquivo, export/tipo e dependência sem uso) em api e web
if (quer('G10')) {
  for (const pasta of ['api', 'web']) {
    jobs.push(async () => {
      const r = await rodar(bin(pasta, 'knip'), ['--reporter', 'json', '--no-progress'], pasta)
      const v = []
      let linhas = ''
      try {
        const j = JSON.parse(r.stdout)
        for (const i of j.issues) {
          const arq = `${pasta}/${i.file}`
          for (const k of ['files', 'exports', 'types', 'namespaceMembers']) {
            if (i[k]?.length) {
              v.push({ id: 'G10', file: arq })
              linhas += `${arq}: ${k} sem uso ${i[k].map((e) => e.name).join(', ')}\n`
            }
          }
          for (const k of ['dependencies', 'devDependencies', 'optionalPeerDependencies']) {
            for (const d of i[k] ?? []) {
              v.push({ id: 'G10', file: arq, extra: d.name })
              linhas += `${arq}: dependência sem uso ${d.name}\n`
            }
          }
        }
      } catch {
        if (r.code !== 0) v.push({ id: 'G10', file: `${pasta}/knip.json` })
      }
      return { titulo: `G10 código morto (${pasta}): knip`, violacoes: v, saida: linhas || (r.code && !v.length ? aviso(r) : '') }
    })
  }
}

const resultados = await Promise.all(jobs.map((j) => j()))

const lista = new Set()
for (const r of resultados) {
  const proprias = r.violacoes.filter((v) => selecionadas.has(v.id))
  for (const v of proprias) lista.add(v.extra ? `${v.id} ${v.file} ${v.extra}` : `${v.id} ${v.file}`)
  console.log(`== ${r.titulo}: ${proprias.length ? 'FALHOU' : 'ok'}`)
  if (proprias.length && r.saida) console.log(r.saida.trimEnd())
}

const ordem = (l) => [Number(l.split(' ')[0].slice(1)), l]
const final = [...lista].sort((a, b) => {
  const [na, sa] = ordem(a)
  const [nb, sb] = ordem(b)
  return na - nb || (sa < sb ? -1 : 1)
})
console.log('')
if (final.length) {
  console.log(`Violações (${final.length}):`)
  for (const l of final) console.log(l)
  process.exit(1)
}
console.log('Gates ok: nenhuma violação.')
