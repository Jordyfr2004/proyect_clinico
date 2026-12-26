import { describe, expect, it } from 'vitest'
import { differences, evaluationOf, quadrants, surfaces } from './dentalEvaluation'
import { toothName } from './odontogramDisplay'

describe('evaluaciones dentales', () => {
  it('respeta FDI en las denticiones permanente, temporal y mixta', () => {
    expect(quadrants('permanente').flatMap((q) => q.pieces)).toHaveLength(32)
    expect(quadrants('temporal').flatMap((q) => q.pieces)).toHaveLength(20)
    expect(new Set(quadrants('mixta').flatMap((q) => q.pieces)).size).toBe(52)
    expect(toothName(55)).toContain('Segundo molar temporal')
    expect(surfaces(11)).toEqual(['pieza', 'mesial', 'distal', 'vestibular', 'palatina', 'incisal'])
    expect(surfaces(85)).toEqual(['pieza', 'mesial', 'distal', 'vestibular', 'lingual', 'oclusal'])
  })
  it('conserva datos anteriores e identifica modificaciones y retiros sin alterar la revisión original', () => {
    const raw = { frontend_web_v1: { teeth: { '11': { condition: 'caries', note: 'Nota anterior' } } }, otro_cliente: { dato: true } }
    const before = evaluationOf(raw)
    const next = structuredClone(before)
    next.teeth['11'].findings = []
    next.teeth['11'].note = 'Nueva nota'
    expect(differences(before, next)).toHaveLength(1)
    expect(before.teeth['11'].note).toBe('Nota anterior')
    expect(raw.otro_cliente).toEqual({ dato: true })
    expect(evaluationOf({ dental_v2: { dentition: 'temporal', note: null, teeth: [] } }).teeth).toEqual({})
  })
})

it('distingue hallazgos agregados, retirados y modificados sin marcar los iguales', async () => {
  const { findingDifferences } = await import('./dentalEvaluation')
  const old = [
    { id: '1', condition: 'caries', surface: 'mesial', category: 'hallazgo' as const },
    { id: '2', condition: 'restauracion', surface: 'distal', category: 'existente' as const },
    { id: '3', condition: 'caries', surface: 'oclusal', category: 'hallazgo' as const },
  ]
  const next = [old[1], { ...old[2], condition: 'fractura' }, { ...old[0], id: '4' }]
  expect(findingDifferences(old, next).map((change) => change.status)).toEqual(['Retirado', 'Modificado', 'Agregado'])
})
