'use strict';{
    let current
    let lastLookup

    HFS.onEvent('showPlay', async ({ meta, setCover }) => {
        current = meta
        const artist = meta.artist?.trim()
        const album = meta.album?.trim()
        if (meta.artwork.length || !artist || !album) return

        // consecutive tracks and resumes usually share the same cover
        if (lastLookup?.artist !== artist || lastLookup.album !== album)
            lastLookup = { artist, album, result: findCover(artist, album) }
        const lookup = lastLookup
        const url = await lookup.result
        if (!url && lastLookup === lookup)
            lastLookup = undefined
        if (url && current === meta)
            setCover(url)
    })

    async function findCover(artist, album) {
        const url = await spotify().catch(() => undefined)
        return url || musicBrainz().catch(() => undefined)

        // both catalogs can suggest unrelated albums even for a very specific search
        function matches(title, artists) {
            return normalize(title) === normalize(album)
                && artists.some(a => normalize(a.name) === normalize(artist))
        }

        function normalize(value) {
            return value.normalize('NFC').toLowerCase().replace(/&/g, ' and ')
                .replace(/[\s.,:;!?()"'’–—_-]+/g, ' ').trim() || value
        }

        async function spotify() {
            // retain the Spotify client used by album-art@4.0.0
            const client = '3f974573800a4ff5b325de9795b8e603:ff188d2860ff44baa57acc79c121a3b9'
            const token = await fetch('https://accounts.spotify.com/api/token', {
                method: 'POST',
                headers: { Authorization: 'Basic ' + btoa(client) },
                body: new URLSearchParams({ grant_type: 'client_credentials' })
            })
            if (!token.ok) return
            const { access_token } = await token.json()
            const params = new URLSearchParams({ q: artist + ' ' + album, type: 'album', limit: 10 })
            const response = await fetch('https://api.spotify.com/v1/search?' + params, {
                headers: { Authorization: 'Bearer ' + access_token }
            })
            if (!response.ok) return
            const { albums } = await response.json()
            return albums.items.find(a => a.images.length && matches(a.name, a.artists))?.images[0].url
        }

        async function musicBrainz() {
            const query = 'artist:"' + escapePhrase(artist) + '" AND releasegroup:"' + escapePhrase(album) + '"'
            const params = new URLSearchParams({ query, fmt: 'json', limit: 10 })
            const url = 'https://musicbrainz.org/ws/2/release-group/?' + params
            let response = await fetch(url)
            // MusicBrainz sometimes reports temporary overload even on the first request
            if (response.status === 503) {
                await new Promise(resolve => setTimeout(resolve, 1500))
                response = await fetch(url)
            }
            if (!response.ok) return
            const data = await response.json()
            const group = data['release-groups'].find(g => matches(g.title, g['artist-credit']))
            if (!group) return
            // a release group can exist without any archived artwork
            const image = new Image()
            image.src = 'https://coverartarchive.org/release-group/' + group.id + '/front-500'
            await image.decode()
            return image.src

            function escapePhrase(value) {
                return value.replace(/["\\]/g, '\\$&')
            }
        }
    }
}
