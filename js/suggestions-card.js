/*
    Replaces the search suggestions section on the search page with cards instead of links.
*/

const script = document.currentScript;
const ITEMS_COUNT = script?.dataset.itemsCount ? parseInt(script.dataset.itemsCount, 10) : 16;
const HORIZONTAL_SCROLL = script?.dataset.horizontalScroll === "true";

const SECTION_SELECTOR = '.verticalSection.searchSuggestions';
const GRACE_DELAY = 300;
const REVEAL_TIMEOUT = 5000;
const RETRY_DELAY = 100;
const FAIL_COOLDOWN = 3000;

function getUserId() {
    const c = window.ApiClient;
    return c?.getCurrentUserId?.() || c?._currentUser?.Id || c?._serverInfo?.UserId || null;
}

function onSearchPage() {
    return location.hash.startsWith('#/search');
}

(function injectCSS() {
    const style = document.createElement('style');
    style.textContent = `
        .verticalSection.searchSuggestions {
            visibility: hidden;
        }
        .verticalSection.searchSuggestions:has(.cs-suggestions),
        html.cs-reveal .verticalSection.searchSuggestions {
            visibility: visible;
        }
        .verticalSection.searchSuggestions:has(.cs-suggestions) > :not(.cs-suggestions) {
            display: none !important;
        }
        .cs-suggestions {
            display: contents;
        }
        .verticalSection.searchSuggestions .sectionTitleContainer {
            padding-left: 0px !important;
            justify-content: center !important;
        }
        ${!HORIZONTAL_SCROLL ? `
        .verticalSection.searchSuggestions .itemsContainer {
            margin-left: 1.2em;
        }
        .searchSuggestions .custom-scroller-container .emby-scrollbuttons.padded-right {
            display: none !important;
        }
        ` : ''}
    `;
    document.head.appendChild(style);
})();

let items = [];
let fetching = false;
let pendingNative = 0;
let lateLoad = onSearchPage();
let graceUntil = 0;
let retryAfter = 0;
let retryTimer = null;
let revealTimer = null;
let checkQueued = false;

function isSuggestionsUrl(href) {
    try {
        const url = new URL(href, location.origin);
        const get = (name) => [...url.searchParams.entries()]
            .filter(([k]) => k.toLowerCase() === name)
            .map(([, v]) => v)
            .join(',')
            .toLowerCase();
        const sortBy = get('sortby').split(',');

        return (
            /\/Items\/?$/i.test(url.pathname) &&
            !!get('userid') &&
            !get('searchterm') &&
            !get('cs_self') &&
            sortBy.includes('isfavoriteorliked') &&
            sortBy.includes('random')
        );
    } catch {
        return false;
    }
}

function rewriteUrl(href) {
    const u = new URL(href, location.origin);
    for (const key of [...u.searchParams.keys()]) {
        if (key.toLowerCase() === 'parentid') u.searchParams.delete(key);
    }
    u.searchParams.set('enableImages', 'true');
    u.searchParams.set('limit', ITEMS_COUNT.toString());
    u.searchParams.delete('imageTypeLimit');
    return u.toString();
}

const originalOpen = XMLHttpRequest.prototype.open;
const originalSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function (method, url, ...args) {
    this.__sugg = false;
    try {
        const href = String(url);
        if (isSuggestionsUrl(href)) {
            url = rewriteUrl(href);
            this.__sugg = true;
        }
    } catch (e) {
        console.warn('[suggestions] open hook failed', e);
    }
    return originalOpen.call(this, method, url, ...args);
};

XMLHttpRequest.prototype.send = function (...args) {
    if (this.__sugg) {
        pendingNative++;
        this.addEventListener('load', () => {
            try {
                const payload = this.responseType === 'json'
                    ? this.response
                    : JSON.parse(this.responseText);
                if (onSearchPage() && Array.isArray(payload?.Items) && payload.Items.length) {
                    items = payload.Items;
                }
            } catch (e) {
                console.warn('[suggestions] could not parse response', e);
            }
        });
        this.addEventListener('loadend', () => {
            pendingNative = Math.max(0, pendingNative - 1);
            scheduleCheck();
        });
    }
    return originalSend.apply(this, args);
};

async function fetchItems() {
    if (fetching) return;

    const client = window.ApiClient;
    const userId = getUserId();
    if (!userId || typeof client?.getJSON !== 'function') {
        retryLater();
        return;
    }
    if (Date.now() < retryAfter) {
        retryLater(retryAfter - Date.now());
        return;
    }

    fetching = true;
    try {
        const u = new URL(client.getUrl('Items'), location.origin);
        u.searchParams.set('userId', userId);
        u.searchParams.set('sortBy', 'IsFavoriteOrLiked,Random');
        u.searchParams.set('includeItemTypes', 'Movie,Series,MusicArtist');
        u.searchParams.set('recursive', 'true');
        u.searchParams.set('limit', ITEMS_COUNT.toString());
        u.searchParams.set('enableImages', 'true');
        u.searchParams.set('enableTotalRecordCount', 'false');
        u.searchParams.set('cs_self', '1');

        const payload = await client.getJSON(u.toString());
        if (onSearchPage() && Array.isArray(payload?.Items) && payload.Items.length) {
            if (!items.length) items = payload.Items;
        } else {
            retryAfter = Date.now() + FAIL_COOLDOWN;
        }
    } catch (e) {
        console.warn('[suggestions] fetch failed', e);
        retryAfter = Date.now() + FAIL_COOLDOWN;
    } finally {
        fetching = false;
        scheduleCheck();
    }
}

function armReveal() {
    if (revealTimer) return;
    revealTimer = setTimeout(() => {
        revealTimer = null;
        document.documentElement.classList.add('cs-reveal');
    }, REVEAL_TIMEOUT);
}

function clearReveal() {
    clearTimeout(revealTimer);
    revealTimer = null;
    document.documentElement.classList.remove('cs-reveal');
}

function retryLater(delay = RETRY_DELAY) {
    if (retryTimer) return;
    retryTimer = setTimeout(() => {
        retryTimer = null;
        scheduleCheck();
    }, delay);
}

function loadImages(root) {
    window.imageLoader?.lazyChildren?.(root);

    const apply = () => {
        root.querySelectorAll('[data-src]').forEach((el) => {
            const src = el.getAttribute('data-src');
            if (!src) return;
            el.removeAttribute('data-src');

            const img = new Image();
            img.onload = () => {
                if (el.tagName === 'IMG') el.src = src;
                else el.style.backgroundImage = `url("${src}")`;
                el.classList.remove('lazy', 'lazy-hidden');
                el.querySelector(':scope > canvas.blurhash-canvas')?.remove();
            };
            img.onerror = () => console.warn('[suggestions] image not found', src);
            img.src = src;
        });
    };

    apply();

    const obs = new MutationObserver(apply);
    obs.observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['data-src']
    });
    setTimeout(() => obs.disconnect(), 5000);
}

function render(sections) {
    for (const parent of sections) {
        if (parent.querySelector(':scope > .cs-suggestions')) continue;

        const section = window.cardBuilder.renderCards(items, 'Suggestions', null);

        const wrap = document.createElement('div');
        wrap.className = 'cs-suggestions';
        wrap.appendChild(section);
        parent.appendChild(wrap);

        if (!HORIZONTAL_SCROLL) {
            wrap.querySelector('.itemsContainer')?.classList.add('vertical-wrap');
        }

        loadImages(wrap);
    }
    clearReveal();
}

function check() {
    if (!onSearchPage()) {
        items = [];
        lateLoad = false;
        graceUntil = 0;
        clearReveal();
        return;
    }

    const sections = [...document.querySelectorAll(SECTION_SELECTOR)];
    if (!sections.length) return;
    if (sections.every((s) => s.querySelector(':scope > .cs-suggestions'))) return;

    armReveal();

    if (items.length) {
        if (window.cardBuilder) render(sections);
        else retryLater();
        return;
    }

    if (pendingNative > 0) return;

    if (lateLoad) {
        void fetchItems();
        return;
    }

    if (!graceUntil) graceUntil = Date.now() + GRACE_DELAY;
    if (Date.now() >= graceUntil) void fetchItems();
    else retryLater(graceUntil - Date.now());
}

function scheduleCheck() {
    if (checkQueued) return;
    checkQueued = true;
    requestAnimationFrame(() => {
        checkQueued = false;
        check();
    });
}

new MutationObserver(scheduleCheck).observe(document.documentElement, {
    childList: true,
    subtree: true
});

window.addEventListener('hashchange', scheduleCheck);
document.addEventListener('viewshow', scheduleCheck);
scheduleCheck();