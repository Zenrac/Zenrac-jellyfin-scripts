/*
    Display video themes for items on their detail pages. Supports OP/ED ordering for anime.
*/

(function () {
    if (window.__videoThemesLoaded) return;
    window.__videoThemesLoaded = true;

    if (!document.getElementById('themeVideoControlsFix')) {
        const style = document.createElement('style');
        style.id = 'themeVideoControlsFix';
        style.textContent = `
            video.themeVideo[controls]::-webkit-media-controls,
            video.themeVideo[controls]::-webkit-media-controls-enclosure,
            video.themeVideo[controls]::-webkit-media-controls-panel {
                display: flex !important;
            }
        `;
        document.head.appendChild(style);
    }

    const GROUPS = [
        { type: 'Opening', title: 'Openings' },
        { type: 'Ending', title: 'Endings' },
        { type: 'Theme Video', title: 'Video Themes' }
    ];

    const getItemId = () => new URLSearchParams(location.hash.split('?')[1]).get('id');
    const isVisible = el => el.clientWidth !== 0 || el.clientHeight !== 0;
    const apiUrl = (path, params) => ApiClient.getUrl(path, params);

    function parseSeason(name, themeIndex) {
        const prefix = name.slice(0, themeIndex);
        const seasonMatches = [...prefix.matchAll(/(?:Season[\s._-]*|S)(\d+)/gi)];
        const seasonMatch = seasonMatches[seasonMatches.length - 1];
        const season = seasonMatch ? parseInt(seasonMatch[1], 10) : 1;
        const suffix = seasonMatch
            ? prefix.slice(seasonMatch.index + seasonMatch[0].length).replace(/^[\s._-]+|[\s._-]+$/g, '')
            : prefix;
        const partMatch = suffix.match(/(part|cour)[\s._-]*(\d+)/i);
        const part = partMatch
            ? parseInt(partMatch[2], 10)
            : /kouhen/i.test(suffix) ? 2 : /zenpen/i.test(suffix) ? 1 : 0;
        const partLabel = partMatch ? `${/^cour$/i.test(partMatch[1]) ? 'Cour' : 'Part'} ${part}` : '';
        const remainder = partMatch
            ? `${suffix.slice(0, partMatch.index)} ${suffix.slice(partMatch.index + partMatch[0].length)}`
            : suffix;
        const suffixLabel = seasonMatch
            ? remainder.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim()
            : !partMatch ? suffix.match(/kouhen|zenpen/i)?.[0] || '' : '';
        const qualifier = [suffixLabel, partLabel].filter(Boolean).join(' ');
        const hasSeasonLabel = seasonMatch || qualifier;

        return {
            season,
            part,
            qualifier,
            label: hasSeasonLabel ? `S${season}${qualifier ? ` ${qualifier}` : ''}` : ''
        };
    }

    function parseTheme(video, showTitle, apiKey) {
        const m = video.Name.match(/\b(OPENING|OP|ENDING|ED)\s*([0-9]+)(?:[\s._-]*[\[(]?\s*v(?:ersion)?\s*([0-9]+)\s*[\])]?)?/i);
        const season = parseSeason(video.Name, m ? m.index : video.Name.length);
        const type = !m ? 'Theme Video' : /^op/i.test(m[1]) ? 'Opening' : 'Ending';
        const order = m ? parseInt(m[2], 10) : 999;
        const version = m && m[3] ? parseInt(m[3], 10) : 0;
        const shortName = m ? `${type} ${order}${version ? ` v${version}` : ''}` : video.Name;
        const baseName = m ? `${type} ${order}` : video.Name;
        return {
            type,
            season: season.season,
            part: season.part,
            qualifier: season.qualifier,
            seasonLabel: season.label,
            order,
            version,
            baseName,
            showTitle,
            name: shortName,
            poster: apiUrl(`Items/${video.Id}/Images/Primary`, { fillHeight: 267, fillWidth: 474, quality: 96 }),
            src: apiUrl(`Videos/${video.Id}/stream`, {
                Static: true,
                mediaSourceId: video.MediaSources?.[0]?.Id || video.Id,
                api_key: apiKey
            })
        };
    }

    function showVideoPopup(playlist, startIndex) {
        document.querySelectorAll('video, audio').forEach(media => media.pause());

        let index = startIndex;

        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.5);backdrop-filter:blur(6px);display:flex;justify-content:center;align-items:center;z-index:98';

        const wrapper = document.createElement('div');
        wrapper.style.cssText = 'position:relative;width:80%;height:80%;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,0.5);overflow:hidden;background:#000';

        const video = document.createElement('video');
        video.className = 'themeVideo';
        video.controls = true;
        video.autoplay = true;
        video.playsInline = true;
        video.crossOrigin = 'anonymous';
        video.style.cssText = 'width:100%;height:100%;object-fit:contain';

        const label = document.createElement('div');
        label.style.cssText = 'position:absolute;top:0;left:0;right:0;padding:14px 18px;color:#fff;font-size:1.1em;background:linear-gradient(rgba(0,0,0,0.6),transparent);display:flex;justify-content:space-between;align-items:center;gap:12px;pointer-events:none';
        const labelText = document.createElement('span');

        const versionSelect = document.createElement('select');
        versionSelect.setAttribute('aria-label', 'Theme version');
        versionSelect.style.cssText = 'max-width:35%;padding:6px 10px;border:0;border-radius:6px;background:rgba(0,0,0,0.75);color:#fff;font-size:0.85em;pointer-events:auto';

        const navButton = (icon, side, step) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.innerHTML = `<span class="material-icons" aria-hidden="true">${icon}</span>`;
            btn.style.cssText = `position:absolute;top:50%;${side}:16px;transform:translateY(-50%);width:48px;height:48px;border:none;border-radius:50%;background:rgba(0,0,0,0.55);color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center`;
            btn.addEventListener('click', () => go(index + step));
            return btn;
        };

        const prevBtn = navButton('skip_previous', 'left', -1);
        const nextBtn = navButton('skip_next', 'right', 1);

        const go = i => {
            const group = playlist[i];
            if (!group) return;
            index = i;
            const selectedVersion = group.selectedVersion || 0;
            versionSelect.replaceChildren();
            group.versions.forEach((theme, versionIndex) => {
                const option = document.createElement('option');
                option.value = String(versionIndex);
                option.textContent = theme.versionLabel;
                versionSelect.appendChild(option);
            });
            versionSelect.value = String(selectedVersion);
            versionSelect.hidden = group.versions.length < 2;

            const theme = group.versions[selectedVersion];
            video.poster = theme.poster;
            video.src = theme.src;
            video.play().catch(() => {});
            const versionLabel = group.versions.length === 1 && theme.version ? ` v${theme.version}` : '';
            labelText.textContent = `${theme.showTitle}${theme.seasonLabel ? ` ${theme.seasonLabel}` : ''} - ${group.name}${versionLabel}`;
            prevBtn.style.display = playlist[i - 1] ? 'flex' : 'none';
            nextBtn.style.display = playlist[i + 1] ? 'flex' : 'none';
        };

        video.addEventListener('ended', () => {
            if (playlist[index + 1]) go(index + 1);
        });

        versionSelect.addEventListener('change', () => {
            const group = playlist[index];
            if (!group) return;
            group.selectedVersion = Number(versionSelect.value);
            const theme = group.versions[group.selectedVersion];
            video.poster = theme.poster;
            video.src = theme.src;
            video.play().catch(() => {});
        });

        const close = () => {
            video.pause();
            video.removeAttribute('src');
            video.load();
            overlay.remove();
            document.removeEventListener('keydown', onKey);
        };

        const onKey = e => {
            if (e.key === 'Escape') close();
        };

        overlay.addEventListener('click', e => {
            if (e.target === overlay) close();
        });
        document.addEventListener('keydown', onKey);

        label.append(labelText, versionSelect);
        wrapper.append(video, label, prevBtn, nextBtn);
        overlay.appendChild(wrapper);
        document.body.appendChild(overlay);
        go(startIndex);
    }

    function createCard(theme, onOpen) {
        const href = location.href;
        const subtitle = theme.versions.length > 1
            ? `${theme.name} (${theme.versions.length} versions)`
            : theme.versions[0].name;
        const card = document.createElement('div');
        card.className = 'card overflowBackdropCard card-hoverable card-withuserdata';
        card.innerHTML = `
            <div class="cardBox cardBox-bottompadded">
                <div class="cardScalable">
                    <div class="cardPadder cardPadder-backdrop lazy-hidden-children">
                        <span class="cardImageIcon material-icons" aria-hidden="true">play_circle</span>
                    </div>
                    <a href="${href}" class="cardImageContainer coveredImage cardContent itemAction lazy blurhashed lazy-image-fadein-fast" data-action="link" style="background-image:url('${theme.poster}')"></a>
                    <div class="cardOverlayContainer itemAction" data-action="link">
                        <a href="${href}" class="cardImageContainer"></a>
                        <button is="paper-icon-button-light" class="cardOverlayButton cardOverlayButton-hover itemAction paper-icon-button-light cardOverlayFab-primary" data-action="resume">
                            <span class="material-icons cardOverlayButtonIcon cardOverlayButtonIcon-hover" aria-hidden="true">play_arrow</span>
                        </button>
                    </div>
                </div>
                <div class="cardText cardTextCentered cardText-first">
                    <bdi><a href="${href}" class="itemAction textActionButton" data-action="link">${theme.showTitle}</a></bdi>
                </div>
                <div class="cardText cardTextCentered cardText-secondary">
                    <bdi>${subtitle}</bdi>
                </div>
            </div>
        `;

        const open = e => {
            e.preventDefault();
            onOpen();
        };
        card.querySelector('.cardOverlayButton').addEventListener('click', open);
        card.querySelector('.cardImageContainer').addEventListener('click', open);
        return card;
    }

    function groupThemeVersions(themes) {
        const groups = new Map();
        themes.forEach(theme => {
            const identity = JSON.stringify([
                theme.type,
                theme.season,
                theme.part,
                theme.qualifier,
                theme.type === 'Theme Video' ? theme.name : theme.order
            ]);
            let group = groups.get(identity);
            if (!group) {
                group = { ...theme, name: theme.baseName, versions: [], selectedVersion: 0 };
                groups.set(identity, group);
            }
            group.versions.push(theme);
        });
        return [...groups.values()].map(group => {
            const originalCount = group.versions.filter(theme => theme.version === 0).length;
            let originalIndex = 0;
            group.versions = group.versions.map(theme => {
                if (theme.version > 0) {
                    return { ...theme, versionLabel: `v${theme.version}` };
                }

                originalIndex++;
                return {
                    ...theme,
                    versionLabel: originalCount > 1 && originalIndex > 1 ? `Part ${originalIndex}` : 'Original'
                };
            });
            return group;
        });
    }

    function initVideoThemes() {
        const itemId = getItemId();
        if (!itemId) return true;

        const existing = document.getElementById('videoThemesSection');
        if (existing && isVisible(existing) && existing.dataset.itemId === itemId) return true;

        const listChildren = Array.from(document.querySelectorAll('#listChildrenCollapsible')).find(isVisible);
        const titleElem = Array.from(document.querySelectorAll('h1.itemName.infoText.parentNameLast')).find(isVisible);
        const apiKey = window.ApiClient?.accessToken();
        if (!listChildren || !titleElem || !apiKey) return false;

        document.querySelectorAll('#videoThemesSection').forEach(e => e.remove());

        const showTitle = titleElem.textContent.trim();
        const section = document.createElement('div');
        section.id = 'videoThemesSection';
        section.dataset.itemId = itemId;
        listChildren.insertAdjacentElement('afterend', section);

        fetch(apiUrl(`Items/${itemId}/ThemeMedia`, { ApiKey: apiKey }))
            .then(r => r.json())
            .then(data => {
                if (getItemId() !== itemId) {
                    section.remove();
                    return;
                }

                const themes = (data.ThemeVideosResult?.Items || [])
                    .filter(v => v.MediaType !== 'Audio')
                    .map(v => parseTheme(v, showTitle, apiKey))
                    .sort((a, b) =>
                        a.season - b.season ||
                        a.part - b.part ||
                        a.qualifier.localeCompare(b.qualifier) ||
                        a.order - b.order ||
                        a.version - b.version);

                const seasonKey = theme => `${theme.season}|${theme.part}|${theme.qualifier}`;
                const showSeasons = themes.some(theme => theme.seasonLabel);
                const groups = GROUPS
                    .map(group => ({
                        type: group.type,
                        title: group.title,
                        items: groupThemeVersions(themes.filter(theme => theme.type === group.type))
                    }))
                    .filter(group => group.items.length);

                if (!groups.length) {
                    section.remove();
                    return;
                }

                const playlist = groups.flatMap(group => group.items);

                groups.forEach(({ type, title, items }) => {
                    const group = document.createElement('div');
                    group.className = 'verticalSection detailVerticalSection';
                    group.innerHTML = `<h2 class="sectionTitle sectionTitle-cards"><span>${title}</span></h2>`;

                    const buckets = [];
                    items.forEach(theme => {
                        const key = seasonKey(theme);
                        let bucket = buckets[buckets.length - 1];
                        if (!bucket || bucket.key !== key) {
                            bucket = { key, label: theme.seasonLabel || 'S1', items: [] };
                            buckets.push(bucket);
                        }
                        bucket.items.push(theme);
                    });

                    buckets.forEach(bucket => {
                        if (showSeasons && type !== 'Theme Video') {
                            const subtitle = document.createElement('h3');
                            subtitle.className = 'sectionTitle';
                            subtitle.style.cssText = 'font-size:1em;opacity:0.7;margin:0.8em 0 0.4em';
                            subtitle.textContent = bucket.label;
                            group.appendChild(subtitle);
                        }

                        const container = document.createElement('div');
                        container.className = 'itemsContainer padded-right vertical-wrap';
                        container.style.textAlign = 'left';

                        bucket.items.forEach(theme => {
                            container.appendChild(
                                createCard(theme, () => showVideoPopup(playlist, playlist.indexOf(theme)))
                            );
                        });

                        group.appendChild(container);
                    });

                    section.appendChild(group);
                });
            })
            .catch(err => {
                console.error('Error fetching theme videos:', err);
                section.remove();
            });

        return true;
    }

    let timer = 0;

    function scheduleInit() {
        clearTimeout(timer);
        let tries = 0;
        const tick = () => {
            if (!location.hash.startsWith('#/details')) return;
            if (!initVideoThemes() && ++tries < 50) timer = setTimeout(tick, 200);
        };
        tick();
    }

    document.addEventListener('viewshow', scheduleInit);
    scheduleInit();
})();