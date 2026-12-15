/*
    Makes cast sections collapsible and collapsed by default.

*/

(function () {
    if (window.__zenrafynCastCollapsibleLoaded) return;
    window.__zenrafynCastCollapsibleLoaded = true;

    const SECTION_CONFIG = [
        { id: "castCollapsible", label: "Cast" },
        { id: "guestCastCollapsible", label: "Guest Cast" }
    ];
    const STORAGE_PREFIX = "zenrafyn.castCollapsed.";
    const POLL_MS = 500;
    const NAV_DELAY_MS = 800;

    let castInterval = null;
    let navTimer = null;

    function isDetailsPage() {
        return location.hash.startsWith("#/details");
    }

    function ensureStyle() {
        if (document.getElementById("zenrafyn-cast-collapse-style")) return;
        const style = document.createElement("style");
        style.id = "zenrafyn-cast-collapse-style";
        style.textContent = `
            .zenrafyn-cast-toggle {
                margin-left: 12px;
                font-size: 12px;
                padding: 4px 10px;
                min-width: auto;
                background: transparent;
                border: 1px solid rgba(255, 255, 255, 0.3) !important;
                border-radius: 4px;
                cursor: pointer;
                color: var(--main-text, #fff) !important;
                align-self: center;
            }
        `;
        document.head.appendChild(style);
    }

    function findTitleContainer(section) {
        return section.querySelector(".sectionTitleContainer")
            || section.querySelector(".sectionTitle")
            || null;
    }

    function getContentNodes(section, titleContainer, button) {
        return Array.from(section.children).filter(node => {
            if (node === titleContainer) return false;
            if (node === button) return false;
            return true;
        });
    }

    function getScrollButtons(section, titleContainer) {
        const scrollButtons = new Set(section.querySelectorAll(".emby-scrollbuttons"));
        if (titleContainer && titleContainer.parentElement) {
            titleContainer.parentElement
                .querySelectorAll(".emby-scrollbuttons")
                .forEach(node => scrollButtons.add(node));
        }
        return scrollButtons;
    }

    function unwrapLegacyContent(section) {
        const wrapper = Array.from(section.children).find(
            node => node.classList && node.classList.contains("zenrafyn-cast-content")
        );
        if (!wrapper) return;
        while (wrapper.firstChild) {
            section.insertBefore(wrapper.firstChild, wrapper);
        }
        wrapper.remove();
    }

    function hasCastContent(section) {
        return Boolean(
            section.querySelector(
                ".itemsContainer .card, .itemsContainer .personCard, .personCard, .card"
            )
        );
    }

    function isForcedVisible(section) {
        return !section.hidden && section.style.display === "block";
    }

    function forceVisibleIfHasContent(section) {
        if (!hasCastContent(section)) return;
        if (isForcedVisible(section)) return;
        section.hidden = false;
        section.style.setProperty("display", "block", "important");
    }

    function getStorageKey(section) {
        return `${STORAGE_PREFIX}${section.id}`;
    }

    function readCollapsedState(section) {
        if (section.dataset.zenrafynCastCollapsed === "true") return true;
        if (section.dataset.zenrafynCastCollapsed === "false") return false;

        try {
            const value = localStorage.getItem(getStorageKey(section));
            if (value === "true") return true;
            if (value === "false") return false;
        } catch (_) {
            // Ignore storage errors and use the default state.
        }
        return true;
    }

    function saveCollapsedState(section, collapsed) {
        try {
            localStorage.setItem(getStorageKey(section), collapsed ? "true" : "false");
        } catch (_) {
            // Ignore storage errors.
        }
    }

    function expectedLabel(collapsed, label) {
        return collapsed ? `Show ${label}` : `Hide ${label}`;
    }

    // Read-only check: true when the section already matches the expected state.
    function isUpToDate(section, collapsed, label) {
        const button = section.querySelector(".zenrafyn-cast-toggle");
        if (!button) return false;
        if (button.textContent !== expectedLabel(collapsed, label)) return false;
        if (section.classList.contains("zenrafyn-cast-collapsed") !== collapsed) return false;

        if (hasCastContent(section) && !isForcedVisible(section)) return false;

        const titleContainer = findTitleContainer(section);
        for (const node of getContentNodes(section, titleContainer, button)) {
            if (node.hidden !== collapsed) return false;
        }
        for (const node of getScrollButtons(section, titleContainer)) {
            if ((node.style.display === "none") !== collapsed) return false;
        }
        return true;
    }

    function setCollapsed(section, button, collapsed, label) {
        const titleContainer = findTitleContainer(section);
        const contentNodes = getContentNodes(section, titleContainer, button);
        const scrollButtons = getScrollButtons(section, titleContainer);

        section.classList.toggle("zenrafyn-cast-collapsed", collapsed);
        contentNodes.forEach(node => {
            if (node.hidden !== collapsed) node.hidden = collapsed;
        });
        scrollButtons.forEach(node => {
            if (collapsed) {
                node.style.setProperty("display", "none", "important");
            } else {
                node.style.removeProperty("display");
            }
        });

        const text = expectedLabel(collapsed, label);
        button.setAttribute("aria-expanded", String(!collapsed));
        if (button.textContent !== text) button.textContent = text;

        const collapsedState = collapsed ? "true" : "false";
        const stateChanged = section.dataset.zenrafynCastCollapsed !== collapsedState;
        section.dataset.zenrafynCastCollapsed = collapsedState;
        if (stateChanged) saveCollapsedState(section, collapsed);
    }

    function setupSection(section, label) {
        if (!section) return;

        const collapsed = readCollapsedState(section);

        // Fast path: nothing to write.
        if (isUpToDate(section, collapsed, label)) return;

        ensureStyle();

        let button = section.querySelector(".zenrafyn-cast-toggle");
        if (!button) {
            unwrapLegacyContent(section);

            const titleContainer = findTitleContainer(section);
            button = document.createElement("button");
            button.type = "button";
            button.className = "zenrafyn-cast-toggle";
            if (titleContainer) {
                titleContainer.appendChild(button);
            } else {
                section.insertBefore(button, section.firstChild);
            }

            button.addEventListener("click", () => {
                const isCollapsed = section.classList.contains("zenrafyn-cast-collapsed");
                setCollapsed(section, button, !isCollapsed, label);
            });
        }

        forceVisibleIfHasContent(section);
        setCollapsed(section, button, collapsed, label);
        section.dataset.zenrafynCastReady = "1";
    }

    function getSectionsById(id) {
        const escapedId = window.CSS && CSS.escape ? CSS.escape(id) : id;
        return Array.from(document.querySelectorAll(`#${escapedId}`));
    }

    function init() {
        SECTION_CONFIG.forEach(config => {
            getSectionsById(config.id).forEach(section => setupSection(section, config.label));
        });
    }

    function tick() {
        if (document.hidden) return;
        init();
    }

    function startCastPolling() {
        if (castInterval) return;
        castInterval = setInterval(tick, POLL_MS);
    }

    function stopCastPolling() {
        if (!castInterval) return;
        clearInterval(castInterval);
        castInterval = null;
    }

    // Start or stop polling depending on the current route.
    function syncPolling() {
        if (isDetailsPage()) {
            init();
            startCastPolling();
        } else {
            stopCastPolling();
        }
    }

    // Debounced: many events fire for one navigation (pushState + hashchange + ...).
    const handleNavigation = () => {
        if (!isDetailsPage()) stopCastPolling();

        clearTimeout(navTimer);
        navTimer = setTimeout(() => {
            navTimer = null;
            syncPolling();
        }, NAV_DELAY_MS);
    };

    syncPolling();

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

    window.addEventListener("hashchange", handleNavigation);
    window.addEventListener("popstate", handleNavigation);
    window.addEventListener("pageshow", handleNavigation);
    document.addEventListener("visibilitychange", () => {
        if (!document.hidden) syncPolling();
    });
})();