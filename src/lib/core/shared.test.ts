import { describe, expect, it } from 'vitest'
import { iconSelector, resolveName, splitName } from './shared.js'

describe('splitName', () => {
    it('splits valid names', () => {
        expect(splitName('lucide:house')).toEqual(['lucide', 'house'])
        expect(splitName('simple-icons:github')).toEqual(['simple-icons', 'github'])
    })
    it.each([
        'house',
        'lucide:',
        ':house',
        'Lucide:house',
        'lucide:house:x',
        'lucide:-x',
        'a b:c',
        ''
    ])('rejects %j', (name) => expect(splitName(name)).toBeNull())
})

describe('resolveName', () => {
    it('applies aliases and strips a leading i-', () => {
        expect(resolveName('close', { close: 'lucide:x' })).toBe('lucide:x')
        expect(resolveName('i-lucide:house', {})).toBe('lucide:house')
        expect(resolveName('lucide:house', {})).toBe('lucide:house')
    })
})

describe('iconSelector', () => {
    it('escapes the colon and wraps in :where()', () => {
        expect(iconSelector('lucide:house', { classPrefix: 'i-', cssWherePseudo: true })).toBe(
            ':where(.i-lucide\\:house)'
        )
        expect(iconSelector('lucide:house', { classPrefix: 'x-', cssWherePseudo: false })).toBe(
            '.x-lucide\\:house'
        )
    })
})
