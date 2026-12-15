/*
    Adds a "remove from Next Up" button to items in the Continue Watching / Next Up sections.

*/
(() => {
    const WATCHING_SECTIONS = [
        '.ContinueWatching',
        '.ContinueWatchingNextUp',
        '.NextUp',
        '[data-section-id="continueWatching"]',
        '[data-section-id="nextUp"]',
        '[data-section-id="continueWatchingAndNextUp"]'
    ];
    const CARD_SELECTOR = WATCHING_SECTIONS.map(s => `${s} .card[data-id]`).join(', ');
    const ACTIVE_ROUTES = ['#/home'];

    function isActiveRoute() {
        const hash = location.hash;
        if (hash === '' || hash === '#/') return true;
        return ACTIVE_ROUTES.some(route => hash.startsWith(route));
    }

    function getJERemove() {
        const JE = window.JellyfinEnhanced;
        if (!JE?.currentSettings?.removeContinueWatchingEnabled) return null;
        return JE.internals?.features?.removeFromHomeSurface || null;
    }

    async function removeWithJE(card, surface) {
        const JE = window.JellyfinEnhanced;
        const itemId = card.dataset.id;
        const hidden = JE.hiddenContent;
        if (!hidden?.getSettings()?.enabled) {
            return getJERemove()?.(itemId, surface, card);
        }

        const item = await ApiClient.getItem(ApiClient.getCurrentUserId(), itemId).catch(() => null);
        const seriesName = item?.SeriesName || card.querySelector('.cardText-first')?.textContent?.trim() || '';
        const episodeCode = Number.isInteger(item?.ParentIndexNumber) && Number.isInteger(item?.IndexNumber)
            ? `S${String(item.ParentIndexNumber).padStart(2, '0')}E${String(item.IndexNumber).padStart(2, '0')}`
            : '';
        const ok = hidden.hideItem({
            itemId,
            name: [seriesName, episodeCode].filter(Boolean).join(' - '),
            type: item?.Type,
            seriesId: item?.SeriesId,
            seriesName: item?.SeriesName,
            seasonNumber: item?.ParentIndexNumber,
            episodeNumber: item?.IndexNumber,
            hideScope: surface
        });
        if (ok) card.classList.add('je-hidden');
        return ok;
    }

    async function removeLegacy(seriesId, card) {
        const token = window.ApiClient?.accessToken?.();
        const userId = window.ApiClient?._currentUser?.Id;
        if (!token || !userId) return false;

        const headers = { Authorization: `MediaBrowser Token="${token}"` };
        const base = `${ApiClient._serverAddress}/Users/${userId}/PlayedItems/${seriesId}`;
        const date = new Date();
        date.setFullYear(date.getFullYear() - 2);

        try {
            const played = await fetch(`${base}?DatePlayed=${encodeURIComponent(date.toISOString())}`, { method: 'POST', headers });
            if (!played.ok) return false;
            const unplayed = await fetch(base, { method: 'DELETE', headers });
            if (!unplayed.ok) return false;
            card.remove();
            return true;
        } catch {
            return false;
        }
    }

    document.addEventListener('click', async e => {
        const eye = e.target.closest?.('.je-hide-btn:not(.je-already-hidden)');
        const card = eye?.closest('.card[data-id]');
        if (!card?.closest(WATCHING_SECTIONS.join(', '))) return;

        const remove = getJERemove();
        const surface = remove && window.JellyfinEnhanced.detectCardSurface(card);
        if (!surface) return;

        e.preventDefault();
        e.stopImmediatePropagation();
        eye.disabled = true;
        card.style.opacity = '0.5';

        if (await removeWithJE(card, surface)) {
            window.JellyfinEnhanced.hideEmptyHomeSections?.();
        }
        card.style.opacity = '';
        eye.disabled = false;
    }, true);

    function tick() {
        if (document.hidden || !isActiveRoute()) return;

        const useJE = !!getJERemove();
        const mode = useJE ? 'je' : 'legacy';

        document.querySelectorAll(CARD_SELECTOR).forEach(card => {
            const existing = card.querySelector('.remove-continue-button');
            if (useJE && card.querySelector('.je-hide-btn:not(.je-already-hidden)')) {
                existing?.remove();
                return;
            }
            if (existing?.dataset.mode === mode) return;
            existing?.remove();

            const JE = window.JellyfinEnhanced;
            const surface = useJE ? JE.detectCardSurface(card) : null;
            const seriesId = card.querySelector('.cardText-first a[data-id]')?.dataset.id;
            const playBtn = card.querySelector('.cardOverlayContainer .cardOverlayFab-primary');
            if (!playBtn || (useJE ? !surface : !seriesId)) return;

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.dataset.mode = mode;
            btn.title = useJE
                ? JE.t(surface === 'nextup' ? 'remove_from_next_up' : 'remove_from_continue_watching')
                : 'Remove from Next Up';
            btn.className = 'remove-continue-button cardOverlayButton cardOverlayButton-hover paper-icon-button-light';
            btn.innerHTML = '<span class="material-icons" aria-hidden="true">close</span>';

            btn.onclick = async e => {
                e.preventDefault();
                e.stopPropagation();
                btn.disabled = true;
                card.style.opacity = '0.5';

                const ok = useJE
                    ? await removeWithJE(card, JE.detectCardSurface(card) || surface)
                    : await removeLegacy(seriesId, card);

                if (ok && useJE) JE.hideEmptyHomeSections?.();
                card.style.opacity = '';
                btn.disabled = false;
            };

            playBtn.insertAdjacentElement('afterend', btn);
        });
    }

    // Start polling on load (cheap no-op outside the home page)
    setInterval(tick, 500);
})();