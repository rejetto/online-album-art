const { test } = require('node:test')
const assert = require('node:assert/strict')
const vm = require('node:vm')
const source = require('node:fs').readFileSync(require.resolve('../dist/public/main.js'), 'utf8')
const artist = 'Deus Ex Machina'
const album = 'Gladium Caeli'

function player(items, groups = []) {
    let play
    const covers = [], requests = []
    vm.runInNewContext(source, {
        HFS: { onEvent(event, callback) { play = callback } },
        URLSearchParams, btoa,
        Image: class { async decode() {} },
        async fetch(url) {
            requests.push(url)
            return Response.json(url.includes('/token') ? { access_token: 'mock' }
                : url.includes('/search?') ? { albums: { items } }
                : { 'release-groups': groups })
        }
    })
    return {
        covers, requests,
        start: tags => play({ meta: { artist, album, artwork: [], ...tags }, setCover: url => covers.push(url) })
    }
}

function result(name, band, url) {
    return { name, artists: [{ name: band }], images: [{ url }] }
}

test('skip unrelated Spotify hits and reuse the matching cover', async () => {
    const p = player([result(album, 'Other', 'wrong'), result('Other', artist, 'wrong'),
        result('Gladium caeli', artist, 'right')])
    await p.start()
    await p.start()
    assert.deepEqual(p.covers, ['right', 'right'])
    assert.equal(p.requests.length, 2)
})

test('use the matching release group when Spotify only suggests another album', async () => {
    const p = player([result('Other', artist, 'wrong')], [
        { title: album, 'artist-credit': [{ name: 'Other' }], id: 'wrong' },
        { title: 'Gladium caeli', 'artist-credit': [{ name: 'Deus ex machina' }], id: 'right' }
    ])
    await p.start()
    assert.deepEqual(p.covers, ['https://coverartarchive.org/release-group/right/front-500'])
})

test('leave the player alone if neither catalog matches', async () => {
    const p = player([])
    await p.start()
    assert.deepEqual(p.covers, [])
})

test('a late result cannot replace local artwork on the next track', async () => {
    const p = player([result(album, artist, 'late')])
    const pending = p.start()
    await p.start({ artwork: [{ src: 'cover.jpg' }] })
    await pending
    assert.deepEqual(p.covers, [])
    assert.equal(p.requests.length, 2)
})
