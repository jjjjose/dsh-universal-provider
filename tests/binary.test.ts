import { afterEach, expect, it, vi } from 'vitest'
import { resolveVersion } from '../src/host/binary.ts'

afterEach(() => vi.unstubAllGlobals())

it('keeps looking across pages when consecutive releases lack a usable download', async () => {
  const release = (version: string, files: string[]) => ({
    tag_name: `v${version}`, draft: false, prerelease: false,
    assets: files.map(name => ({ name })),
  })
  const firstPage = [
    ...Array.from({ length: 28 }, (_, i) => ({
      ...release(`9.0.0-beta.${28 - i}`, []), prerelease: true,
    })),
    release('8.1.20', ['checksums.txt']),
    release('8.1.19', ['CLIProxyAPI_8.1.19_darwin_amd64.tar.gz']),
  ]
  const secondPage = [release('8.1.18', ['checksums.txt', 'CLIProxyAPI_8.1.18_darwin_amd64.tar.gz'])]
  const pages: string[] = []
  vi.stubGlobal('fetch', async (request: Request) => {
    const page = new URL(request.url).searchParams.get('page')
    if (page !== String(pages.length + 1) || pages.length >= 2)
      throw new Error(`Unexpected release page: ${page}`)
    pages.push(page!)
    return Response.json(page === '1' ? firstPage : secondPage)
  })
  expect(await resolveVersion('latest', undefined, 'darwin', 'x64')).toBe('8.1.18')
  expect(pages).toEqual(['1', '2'])
})

it('resolves latest per architecture without changing explicit pins', async () => {
  const releases = [
    ['8.1.14', ['aarch64']],
    ['8.1.13', ['aarch64', 'amd64']],
  ] as const
  const fetch = vi.fn(async () => Response.json(releases.map(([version, cpus]) => ({
    tag_name: `v${version}`, draft: false, prerelease: false,
    assets: ['checksums.txt', ...cpus.map(cpu => `CLIProxyAPI_${version}_darwin_${cpu}.tar.gz`)].map(name => ({ name })),
  }))))
  vi.stubGlobal('fetch', fetch)
  const log = vi.fn()
  expect(await resolveVersion('latest', undefined, 'darwin', 'x64', log)).toBe('8.1.13')
  expect(log).toHaveBeenCalledWith('CLIProxyAPI 8.1.14 has no verified download for darwin/x64. Using 8.1.13 instead.')
  expect(await resolveVersion('latest', undefined, 'darwin', 'arm64', log)).toBe('8.1.14')
  expect(log).toHaveBeenCalledTimes(1)
  expect(await resolveVersion('v8.1.14', undefined, 'darwin', 'x64')).toBe('8.1.14')
  expect(fetch).toHaveBeenCalledTimes(2)
})
