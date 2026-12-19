/*
    This script adds a "random item" button to certain sections on the Jellyfin homepage.
    Clicking the button will either navigate to a random item's page or play a random item directly if Ctrl is held.
    It also adds a "hide watched" button to hide already watched episodes in specific sections.
*/

const scriptSectionButton = document.currentScript;
function parseSectionSetting(attributeName, fallbackSections) {
    if (!scriptSectionButton || !scriptSectionButton.hasAttribute(attributeName)) {
        return fallbackSections;
    }

    const rawValue = scriptSectionButton.getAttribute(attributeName) || '';
    const normalized = rawValue.trim();
    if (normalized === '') {
        return [];
    }

    return rawValue.split(',')
        .map(s => s.trim())
        .filter(Boolean);
}

const DICE_SECTION = parseSectionSetting('data-dice-button-section', [
    'LatestShows',
    'RecentlyAddedShows',
    'NextUp',
    'ContinueWatchingNextUp',
    'ContinueWatching',
    'nextUp',
    'continueWatchingAndNextUp',
    'continueWatching',
    'new-episodes',
    'watchlist'
]);
const HIDE_SECTION = parseSectionSetting('data-hide-button-section', [
    'LatestShows',
    'RecentlyAddedShows',
    'new-episodes'
]);
const DEFAULT_COUNT_SECTION = [
    'NextUp',
    'ContinueWatchingNextUp',
    'ContinueWatching',
    'nextUp',
    'continueWatchingAndNextUp',
    'continueWatching',
    'watchlist'
];
const COUNT_SECTION = parseSectionSetting('data-count-section', null);
const SECTION_SELECTOR = 'div.verticalSection, [data-section-id], [data-custom-section-id]';
const INIT_POLL_MS = 300;
const INIT_MAX_ATTEMPTS = 100;
const NAV_DELAY_MS = 800;

let sectionObserver = null;
let sectionObserverTarget = null;
let initTimer = null;
let navTimer = null;
let pendingNodes = new Set();
let flushScheduled = false;

function ensureCountStyle() {
    if (document.getElementById('section-count-style')) return;
    const style = document.createElement('style');
    style.id = 'section-count-style';
    style.textContent = `
        .sectionTitleContainer .section-count-badge {
            box-sizing: border-box;
            min-width: 1.75em;
            height: 1.5em;
            padding: 0 0.45em;
            border: 1px solid rgba(255, 255, 255, 0.18);
            border-radius: 999px;
            font-size: 0.62em;
            font-weight: 700;
            line-height: 1;
            background: rgba(255, 255, 255, 0.12);
            color: var(--main-text, #fff);
            display: inline-flex;
            align-items: center;
            justify-content: center;
            vertical-align: middle;
            font-variant-numeric: tabular-nums;
            box-shadow: 0 1px 4px rgba(0, 0, 0, 0.2);
        }

        .sectionTitleContainer .sectionTitle .section-count-badge {
            margin-inline-start: 0.45em !important;
        }

        @keyframes home-section-button-dice {
            0%, 100% { transform: rotate(0deg) scale(1); }
            10%, 30%, 50% { transform: rotate(-10deg) scale(1.1); }
            20%, 40% { transform: rotate(10deg) scale(1.1); }
            60% { transform: rotate(360deg) scale(1); }
        }
    `;
    document.head.appendChild(style);
}

const HIDDEN_CARD_SELECTOR = '.je-hidden';

function isCardVisible(card) {
    return !card.closest(HIDDEN_CARD_SELECTOR) && card.offsetParent !== null;
}

function getSectionCards(section) {
    return Array.from(section.querySelectorAll('.card:not(.cardPlaceholder)'));
}

function getSectionItemCount(section) {
    return getSectionCards(section).filter(isCardVisible).length;
}

function getSectionItemLimit(sectionConfig) {
    const queryLimits = (sectionConfig?.queries || [])
        .map(query => Number(query?.queryOptions?.Limit))
        .filter(limit => Number.isFinite(limit) && limit > 0);
    if (queryLimits.length) return Math.max(...queryLimits);

    const itemLimit = Number(sectionConfig?.itemLimit);
    return Number.isFinite(itemLimit) && itemLimit > 0 ? itemLimit : null;
}

function findKefinSectionConfig(groups, sectionId) {
    const pending = Array.isArray(groups) ? [...groups] : [];
    while (pending.length) {
        const config = pending.pop();
        if (config?.id === sectionId) return config;
        if (Array.isArray(config?.sections)) pending.push(...config.sections);
    }
    return null;
}

function getKefinSectionLimit(section) {
    const sectionId = section.getAttribute('data-custom-section-id')
        || section.getAttribute('data-section-id');
    if (!sectionId) return null;

    const kefinConfig = window.KefinTweaksConfig;
    if (!kefinConfig) return null;

    const legacyHome = kefinConfig.homeScreen;
    const legacySection = legacyHome?.[sectionId]
        || legacyHome?.customSections?.find(config => config.id === sectionId);
    const legacyLimit = getSectionItemLimit(legacySection);
    if (legacyLimit) return legacyLimit;

    const homeConfig = kefinConfig.homeScreenConfig;
    const sectionGroups = [
        ...(Array.isArray(homeConfig?.HOME_SECTION_GROUPS) ? homeConfig.HOME_SECTION_GROUPS : []),
        ...(Array.isArray(homeConfig?.SEASONAL_SECTION_GROUPS) ? homeConfig.SEASONAL_SECTION_GROUPS : []),
        ...(Array.isArray(homeConfig?.CUSTOM_SECTION_GROUPS) ? homeConfig.CUSTOM_SECTION_GROUPS : [])
    ];
    const configuredLimit = getSectionItemLimit(findKefinSectionConfig(sectionGroups, sectionId));
    if (configuredLimit !== null) return configuredLimit;

    const defaultConfig = window.KefinHomeConfig2;
    const defaultGroups = [
        ...(Array.isArray(defaultConfig?.HOME_SECTION_GROUPS) ? defaultConfig.HOME_SECTION_GROUPS : []),
        ...(Array.isArray(defaultConfig?.SEASONAL_SECTION_GROUPS) ? defaultConfig.SEASONAL_SECTION_GROUPS : []),
        ...(Array.isArray(defaultConfig?.CUSTOM_SECTION_GROUPS) ? defaultConfig.CUSTOM_SECTION_GROUPS : [])
    ];
    return getSectionItemLimit(findKefinSectionConfig(defaultGroups, sectionId));
}

function clearCountRetry(section) {
    if (section._countRetryTimer) {
        clearTimeout(section._countRetryTimer);
        section._countRetryTimer = null;
    }
}

function updateSectionCount(section, options = {}) {
    const badge = section._countBadge;
    if (!badge) return;

    const { retryIfZero = false } = options;
    const count = getSectionItemCount(section);
    const limit = getKefinSectionLimit(section);
    const total = getSectionCards(section).length;
    const hiddenCount = total - count;
    const isAtLimit = limit !== null && total >= limit;
    badge.textContent = isAtLimit ? `${count}+` : `${count}`;
    const details = [];
    if (hiddenCount > 0) details.push(`${hiddenCount} hidden`);
    if (isAtLimit) details.push(`KefinTweaks limit: ${limit}`);
    const label = isAtLimit ? `At least ${count} items` : `${count} items`;
    badge.title = details.length ? `${label} (${details.join(', ')})` : label;

    if (!retryIfZero) return;

    if (count > 0) {
        section._countRetryAttempts = 0;
        clearCountRetry(section);
        return;
    }

    const attempts = section._countRetryAttempts || 0;
    if (attempts >= 10 || section._countRetryTimer) return;

    section._countRetryAttempts = attempts + 1;
    section._countRetryTimer = setTimeout(() => {
        section._countRetryTimer = null;
        updateSectionCount(section, { retryIfZero: true });
    }, 300);
}

function ensureCountBadge(section, titleContainer) {
    ensureCountStyle();
    if (!section._countBadge) {
        const badge = document.createElement('span');
        badge.className = 'section-count-badge';
        section._countBadge = badge;
    }

    const title = titleContainer.querySelector('.sectionTitle.sectionTitle-cards')
        || titleContainer.querySelector('.sectionTitle');
    const mount = title || titleContainer;
    if (section._countBadge.parentNode !== mount) {
        mount.appendChild(section._countBadge);
    }

    updateSectionCount(section, { retryIfZero: true });
}

function createDiceButton(section, inline = false) {
    const randomBtn = document.createElement('button');
    randomBtn.type = 'button';
    randomBtn.className = inline
        ? 'show-all-button paper-icon-button-light randomItemButton'
        : 'headerButton headerButtonRight paper-icon-button-light randomItemButton';
    if (!inline) {
        randomBtn.is = 'paper-icon-button-light';
    }
    randomBtn.title = 'Pick a random item (Ctrl + click plays immediately)';
    randomBtn.setAttribute('aria-label', randomBtn.title);
    randomBtn.innerHTML = '<span class="material-icons casino" aria-hidden="true"></span>';
    if (!inline) {
        randomBtn.style.marginBottom = '0.35em';
        randomBtn.style.marginRight = '5px';
    }

    const icon = randomBtn.querySelector('.material-icons');
    randomBtn.addEventListener('mouseenter', () => {
        icon.style.animation = 'home-section-button-dice 1.5s';
    });
    randomBtn.addEventListener('animationend', () => {
        icon.style.animation = '';
    });

    randomBtn.addEventListener('click', e => {
        const visibleCards = [...section.querySelectorAll('.card-withuserdata')]
            .filter(isCardVisible);

        if (!visibleCards.length) return;

        const randomCard = visibleCards[Math.floor(Math.random() * visibleCards.length)];

        if (e.ctrlKey) {
            const play = randomCard.querySelector('span.play_arrow');
            if (play) play.click();
        } else {
            const link = randomCard.querySelector('.itemAction.textActionButton')?.getAttribute('href');
            if (link) window.location.href = link;
        }
    });
    return randomBtn;
}

function createHideButton(section, inline = false) {
    const hideBtn = document.createElement('button');
    hideBtn.className = inline
        ? 'show-all-button paper-icon-button-light hide-watched-button'
        : 'hide-watched-button';
    hideBtn.title = 'Hide watched episodes';
    let icon = null;
    if (inline) {
        icon = document.createElement('span');
        icon.className = 'material-icons';
        icon.textContent = 'visibility_off';
        icon.setAttribute('aria-hidden', 'true');
        hideBtn.appendChild(icon);
    } else {
        hideBtn.textContent = 'Hide Watched';
    }

    if (!inline) {
        hideBtn.style.cssText = `
            margin-left: 10px;
            font-size: 12px;
            padding: 4px 8px;
            min-width: auto;
            background: transparent;
            border: 1px solid rgba(255, 255, 255, 0.3) !important;
            border-radius: 4px;
            cursor: pointer;
            color: var(--main-text, #fff) !important;
            margin-bottom: 0.35em;
            align-self: center;
        `;
    }

    let hidden = false;
    hideBtn.onclick = () => {
        hidden = !hidden;
        hideBtn.title = hidden ? 'Show watched episodes' : 'Hide watched episodes';
        if (icon) {
            icon.textContent = hidden ? 'visibility' : 'visibility_off';
        } else {
            hideBtn.textContent = hidden ? 'Show Watched' : 'Hide Watched';
        }

        section.querySelectorAll('.card-withuserdata').forEach(card => {
            const watched = card.querySelector('button[data-played="true"]');
            if (watched) card.style.display = hidden ? 'none' : '';
        });
        updateSectionCount(section);
    };
    return hideBtn;
}

function tryInit() {
    if (!document.querySelector('.sectionTitleContainer')) return false;

    console.debug('HomeSectionButton: Initializing section buttons');
    addSectionButtons();
    observeSectionChanges();
    return true;
}

// Only one init loop can exist at a time. It checks right away, then polls
// until the section titles exist (or gives up; the next navigation restarts it).
function init() {
    if (initTimer !== null) return;
    if (tryInit()) return;

    let attempts = 0;
    initTimer = setInterval(() => {
        attempts += 1;
        if (tryInit() || attempts >= INIT_MAX_ATTEMPTS) {
            clearInterval(initTimer);
            initTimer = null;
        }
    }, INIT_POLL_MS);
}


function addSectionButtons(root = document) {
    const sections = [];
    if (root.matches?.(SECTION_SELECTOR)) sections.push(root);
    root.querySelectorAll?.(SECTION_SELECTOR).forEach(section => sections.push(section));

    sections.forEach(section => {
        const titleContainer = section.querySelector('.sectionTitleContainer');
        if (!titleContainer) return;

        const sectionId = section.getAttribute('data-section-id')
            || section.getAttribute('data-custom-section-id');
        const hideAllowed =
            HIDE_SECTION.some(cls => section.classList.contains(cls)) ||
            HIDE_SECTION.includes(sectionId);

        const diceAllowed =
            DICE_SECTION.some(cls => section.classList.contains(cls)) ||
            DICE_SECTION.includes(sectionId);

        const inlineControls = titleContainer.querySelector('.section-controls-inline');
        const controlMount = inlineControls || titleContainer;

        if (hideAllowed) {
            const existingHideButton = titleContainer.querySelector('.hide-watched-button');
            if (existingHideButton) {
                if (inlineControls && !inlineControls.contains(existingHideButton)) {
                    inlineControls.appendChild(existingHideButton);
                }
            } else {
                controlMount.appendChild(createHideButton(section, !!inlineControls));
            }
        }

        if (diceAllowed) {
            const existingDiceButton = section.querySelector('.randomItemButton');
            if (existingDiceButton) {
                if (inlineControls && !inlineControls.contains(existingDiceButton)) {
                    inlineControls.appendChild(existingDiceButton);
                }
            } else {
                controlMount.appendChild(createDiceButton(section, !!inlineControls));
            }
        }

        const countAllowed = COUNT_SECTION
            ? COUNT_SECTION.some(cls => section.classList.contains(cls)) || COUNT_SECTION.includes(sectionId)
            : (DEFAULT_COUNT_SECTION.some(cls => section.classList.contains(cls)) || DEFAULT_COUNT_SECTION.includes(sectionId));
    
        if (countAllowed && titleContainer) {
            ensureCountBadge(section, titleContainer);
        }
    });
}

function updateSectionButtonsForNode(node) {
    if (!node || node.nodeType !== 1) return;

    addSectionButtons(node);
    const parentSection = node.closest?.(SECTION_SELECTOR);
    if (parentSection) {
        addSectionButtons(parentSection);
    }
}

const pendingRecounts = new Set();

function scheduleRecount(section) {
    if (!pendingRecounts.size) {
        requestAnimationFrame(() => {
            pendingRecounts.forEach(s => updateSectionCount(s));
            pendingRecounts.clear();
        });
    }
    pendingRecounts.add(section);
}

// Process all nodes added during a frame in one go.
function flushPendingNodes() {
    flushScheduled = false;
    const nodes = pendingNodes;
    pendingNodes = new Set();
    nodes.forEach(node => {
        if (node.isConnected) updateSectionButtonsForNode(node);
    });
}

function observeSectionChanges() {
    if (typeof MutationObserver === 'undefined') return;

    const target = document.querySelector('#homeTab .sections');
    if (!target || target === sectionObserverTarget) return;

    sectionObserver?.disconnect();
    sectionObserver = new MutationObserver(mutations => {
        mutations.forEach(mutation => {
            if (mutation.type === 'attributes') {
                if (mutation.target.matches('.card')) {
                    const section = mutation.target.closest(SECTION_SELECTOR);
                    if (section?._countBadge) scheduleRecount(section);
                }
                return;
            }
            mutation.addedNodes.forEach(node => {
                if (node.nodeType === 1) pendingNodes.add(node);
            });
        });

        if (pendingNodes.size && !flushScheduled) {
            flushScheduled = true;
            requestAnimationFrame(flushPendingNodes);
        }
    });
    sectionObserver.observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style']
    });
    sectionObserverTarget = target;
}

// Debounced: one navigation fires several of the events below.
const handleNavigation = () => {
    clearTimeout(navTimer);
    navTimer = setTimeout(() => {
        navTimer = null;
        console.debug('HomeSectionButton: Navigation detected, re-initializing');
        init();
    }, NAV_DELAY_MS);
};

const originalPushState = history.pushState;
history.pushState = function (...args) {
    const result = originalPushState.apply(this, args);
    handleNavigation();
    return result;
};

const originalReplaceState = history.replaceState;
history.replaceState = function (...args) {
    const result = originalReplaceState.apply(this, args);
    handleNavigation();
    return result;
};

window.addEventListener('hashchange', handleNavigation);
window.addEventListener('popstate', handleNavigation);
window.addEventListener('pageshow', handleNavigation);
window.addEventListener('focus', handleNavigation);

init();