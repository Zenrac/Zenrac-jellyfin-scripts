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

    function isHiddenContentRoute() {
        return location.hash.includes('jeTab=hidden-content');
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
            card?.remove();
            return true;
        } catch {
            return false;
        }
    }

    function confirmDeletion(seriesName) {
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.style.cssText = 'position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,0.7);display:flex;align-items:center;justify-content:center;padding:16px;';

            const box = document.createElement('div');
            box.style.cssText = 'background:#202020;color:#fff;max-width:380px;width:100%;border-radius:8px;padding:20px 24px;box-shadow:0 8px 32px rgba(0,0,0,0.6);';

            const title = document.createElement('h2');
            title.style.cssText = 'margin:0 0 10px;font-size:1.2em;display:flex;align-items:center;gap:8px;';
            title.innerHTML = '<span class="material-icons" aria-hidden="true" style="color:#e53935">delete</span><span>Delete for real?</span>';

            const text = document.createElement('p');
            text.style.cssText = 'margin:0 0 20px;line-height:1.5;color:rgba(255,255,255,0.85);';
            const strong = document.createElement('strong');
            strong.textContent = seriesName || 'This series';
            text.append(strong, ' will be actually removed from Next Up, not just hidden. You will lose its watch history.');

            const actions = document.createElement('div');
            actions.style.cssText = 'display:flex;justify-content:flex-end;gap:10px;';

            const cancel = document.createElement('button');
            cancel.type = 'button';
            cancel.textContent = 'Cancel';
            cancel.style.cssText = 'padding:8px 16px;cursor:pointer;border:none;border-radius:4px;background:rgba(255,255,255,0.12);color:#fff;';

            const confirm = document.createElement('button');
            confirm.type = 'button';
            confirm.textContent = 'Delete';
            confirm.style.cssText = 'padding:8px 16px;cursor:pointer;border:none;border-radius:4px;background:#e53935;color:#fff;font-weight:600;';

            const close = result => {
                document.removeEventListener('keydown', onKey, true);
                overlay.remove();
                resolve(result);
            };
            const onKey = e => {
                if (e.key === 'Escape') {
                    e.stopPropagation();
                    close(false);
                }
            };

            cancel.onclick = () => close(false);
            confirm.onclick = () => close(true);
            overlay.addEventListener('click', e => {
                if (e.target === overlay) close(false);
            });
            document.addEventListener('keydown', onKey, true);

            actions.append(cancel, confirm);
            box.append(title, text, actions);
            overlay.append(box);
            document.body.append(overlay);
            cancel.focus();
        });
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

    function getIdFromHref(href) {
        return new URLSearchParams((href || '').split('?')[1] || '').get('id');
    }

    function getSeriesIdFromGroupCard(groupCard) {
        return getIdFromHref(groupCard.querySelector('.je-hidden-group-name')?.getAttribute('href'));
    }

    function getHiddenItemIds(groupCard) {
        return [...groupCard.querySelectorAll('.je-hidden-group-item-label')]
            .map(label => getIdFromHref(label.getAttribute('href')))
            .filter(Boolean);
    }

    async function deleteHiddenGroup(groupCard, seriesId) {
        const hidden = window.JellyfinEnhanced?.hiddenContent;
        const itemIds = getHiddenItemIds(groupCard);
        if (typeof hidden?.unhideItem !== 'function' || !itemIds.length) return false;

        try {
            for (const id of itemIds) {
                if (await hidden.unhideItem(id) === false) return false;
            }
            await hidden.flushPendingSave?.();
        } catch {
            return false;
        }

        return removeLegacy(seriesId);
    }

    function tickHiddenPage() {
        if (document.hidden || !isHiddenContentRoute()) return;

        const adminFilter = document.querySelector('.je-hidden-admin-user-filter');
        const viewingOtherUser = !!adminFilter?.value;

        document.querySelectorAll('.je-hidden-group-card').forEach(groupCard => {
            const existing = groupCard.querySelector('.je-hidden-legacy-remove');

            if (viewingOtherUser || !groupCard.querySelector('.je-hidden-scoped-badge')) {
                existing?.remove();
                return;
            }
            if (existing) return;

            const seriesId = getSeriesIdFromGroupCard(groupCard);
            if (!seriesId) return;

            const seriesName = groupCard.querySelector('.je-hidden-group-name')?.textContent?.trim() || '';

            if (getComputedStyle(groupCard).position === 'static') {
                groupCard.style.position = 'relative';
            }

            const btn = document.createElement('button');
            btn.type = 'button';
            btn.title = 'Delete from Continue Watching / Next Up';
            btn.setAttribute('aria-label', btn.title);
            btn.className = 'je-hidden-legacy-remove';
            btn.style.cssText = 'position:absolute;top:8px;right:8px;z-index:2;width:36px;height:36px;padding:0;display:flex;align-items:center;justify-content:center;cursor:pointer;border:none;border-radius:50%;background:rgba(0,0,0,0.75);color:#fff;transition:background 0.15s;';
            btn.innerHTML = '<span class="material-icons" aria-hidden="true">delete</span>';
            btn.onmouseenter = () => { btn.style.background = '#e53935'; };
            btn.onmouseleave = () => { btn.style.background = 'rgba(0,0,0,0.75)'; };

            btn.onclick = async e => {
                e.preventDefault();
                e.stopPropagation();
                if (!await confirmDeletion(seriesName)) return;

                btn.disabled = true;
                groupCard.style.opacity = '0.5';

                const ok = await deleteHiddenGroup(groupCard, seriesId);
                if (!ok) {
                    groupCard.style.opacity = '';
                    btn.disabled = false;
                    return;
                }

                groupCard.remove();
            };

            groupCard.append(btn);
        });
    }

    // Start polling on load (cheap no-op outside the home page)
    setInterval(() => { tick(); tickHiddenPage(); }, 500);
})();