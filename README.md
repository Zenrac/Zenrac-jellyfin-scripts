![BANNER](https://i.imgur.com/7IaLK4s.png)

A collection of useful JavaScript scripts and CSS snippets to enhance your [Jellyfin](https://github.com/jellyfin/jellyfin) web client and improve your overall experience.

![GitHub stars](https://img.shields.io/github/stars/Zenrac/Zenrac-jellyfin-scripts?style=flat-square)
![License](https://img.shields.io/github/license/Zenrac/Zenrac-jellyfin-scripts?style=flat-square)
![Tested Jellyfin versions](https://img.shields.io/badge/tested%20on-Jellyfin%2010.11%20%7C%2012.X-00A4DC?style=flat-square)

## 🛠️ Prerequisites

- Tested on Jellyfin Web Client **v10.11** and **v12.X**.
- **CSS snippets** can be added directly via `Dashboard > Branding` or through external plugins.
- **JavaScript scripts** can be added using [Jellyfin-JavaScript-Injector](https://github.com/n00bcodr/Jellyfin-JavaScript-Injector).


## CSS Snippets

### Remove "My Media" from Home Page
```css
@import url("https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/css/remove-my-media.css");
```
### Remove "Cast" from show pages
```css
@import url("https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/css/remove-cast.css");
```

### Show full season/movie name in show/collection
```css
@import url("https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/css/show-full-season-name.css");
```

## JavaScript Scripts

### Display cards in search suggestion

Replace hyperlinks in search's suggestions with cards. Uses [KefinTweaks plugin](https://github.com/ranaldsgift/KefinTweaks) card builder.

![Suggestion Before](https://i.imgur.com/r3EaAjq.png)
![Suggestion](https://i.imgur.com/h93qErB.png)

You can configure:
- `itemsCount` - number of items to display.
- `horizontalScroll` - enable horizontal scrolling instead of vertical wrap.

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/suggestions-card.js";
s.dataset.itemsCount = 20;
s.dataset.horizontalScroll = "false";
s.async = true;
document.head.appendChild(s);
```

---

### Open Jellyfin Links in New Tab

Allows Ctrl + click and middle click to open Jellyfin internal links in a new browser tab.
Also supports the header Home button and the header Back button when a previous Jellyfin route is known in the current session.

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/open-links-new-tab.js";
s.async = true;
document.head.appendChild(s);
```

---

### Action Sheet Open in New Tab

Adds an "Open in new tab" option to Jellyfin item action sheets opened from right click.

![Action Sheet Open in New Tab](https://i.imgur.com/sgufneu.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/action-sheet-open-new-tab.js";
s.async = true;
document.head.appendChild(s);
```

---

### Clickable Header Logo

Allows clicking the header logo to return Home. Also modifies the 'Home' tab behavior to match the 'Home' in menu, fixing a issue with [Media Bar Plugin](https://github.com/IAmParadox27/jellyfin-plugin-media-bar). 

![Clickable Header Logo](https://i.imgur.com/MV60FW9.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/clickable-header-logo.js";
s.async = true;
document.head.appendChild(s);
```

---

### Remove Next Up Items

Enhances the [KefinTweaks plugin](https://github.com/ranaldsgift/KefinTweaks) to also be able to remove items from Next Up (it currently only allows removing Watching items)

![NextUp](https://i.imgur.com/W3lLf20.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/remove-nextup-item.js";
s.async = true;
document.head.appendChild(s);
```
---

### Dashboard Spectator Mode

Adds an eye button to active playback cards on the Jellyfin dashboard. Administrators can open a synchronized spectator window for a user and follow movies or episodes currently playing on another session.

![Dashboard Spectator Mode](https://i.imgur.com/Aq4keDH.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/dashboard-spectator.js";
s.async = true;
document.head.appendChild(s);
```

---

### Subtitle Size and Position Controls

Adds an **Aa** button to the video player controls. Use the sliders to change subtitle size (50–300%) and vertical position.

Settings apply to the current page session and reset when the page is reloaded.

![Subtitle Size and Position Controls](https://i.imgur.com/ZHMVpGV.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/subtitle-size-changer.js";
s.async = true;
document.head.appendChild(s);
```

---

### Anime List Rating Prompt (AniList/MyAnimeList)

Prompts you to rate an anime after watching its final episode. Requires the [jellyfin-ani-sync](https://github.com/vosmiic/jellyfin-ani-sync) plugin with the AniList provider configured and enabled for your current user. MAL requires a reverse proxy on your server (/mal-api/*). Automatically detects your AniList scoring format.

![AniList rating from 1 to 10](https://i.imgur.com/vx48AMX.png)
![AniList rating from 1 to 100](https://i.imgur.com/GJIkRZQ.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/update-anilist-score.js";
s.async = true;
document.head.appendChild(s);
```

---

### Video Theme Player Modal

Enabling `Settings > Display > Theme videos` adds a button to open the video theme player in a modal.

![Open player](https://i.imgur.com/mQWxps5.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/open-player-video-theme.js";
s.async = true;
document.head.appendChild(s);
```

---

### Video Themes List

Adds video themes in show details. Ordering for Openings/Endings is supported. Built-in player in a modal.

![Video Theme](https://i.imgur.com/gUiAvGD.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/display-video-theme.js";
s.async = true;
document.head.appendChild(s);
```

---

### More buttons on home sections

Adds "Hide Watched" and "Random Dice" buttons to specified sections (can be configured individually). Uses [Jellyfin-Enhanced](https://github.com/n00bcodr/Jellyfin-Enhanced) for random dice. This supports [KefinTweaks plugin](https://github.com/ranaldsgift/KefinTweaks) section IDs.

![Home Buttons](https://i.imgur.com/yFNgA4F.png)

![Home Button With Counts](https://i.imgur.com/00uIPSU.png)

You can configure:
- `diceButtonSection` - Comma-separated list of section identifiers or class names where the Random (dice) button should be added.
- `hideButtonSection` - Comma-separated list of section identifiers or class names where the Hide Watched button should be added.
- `countSection` - Comma-separated list of section identifiers or class names where the item count badge should be added (defaults to `NextUp`, `ContinueWatchingNextUp`, `ContinueWatching`, `nextUp`, `continueWatchingAndNextUp`, `continueWatching`, `watchlist`).

For KefinTweaks sections, the badge shows `N+` when the visible item count reaches that section's configured limit.

To explicitly disable one of these features, set it to an empty string (`""`).

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/home-section-button.js";
s.dataset.diceButtonSection = "LatestShows,RecentlyAddedShows,new-episodes,watchlist,NextUp,ContinueWatchingNextUp,ContinueWatching,nextUp,continueWatchingAndNextUp,continueWatching";
s.dataset.hideButtonSection = "LatestShows,RecentlyAddedShows,new-episodes";
s.dataset.countSection = "LatestShows,RecentlyAddedShows,new-episodes,watchlist,NextUp,ContinueWatchingNextUp,ContinueWatching,nextUp,continueWatchingAndNextUp,continueWatching";
s.async = true;
document.head.appendChild(s);
```

---

### Clickable Upcoming Cards (Shows/Movies)

Makes Upcoming Shows/Upcoming Movies cards from [Home Screen Sections](https://github.com/IAmParadox27/jellyfin-plugin-home-sections) clickable by linking them to the item details page. Uses the [Jellyfin-Enhanced](github.com/n00bcodr/Jellyfin-Enhanced) ARR calendar endpoint to map titles to Jellyfin items.

![ClickableUpcoming](https://i.imgur.com/AxUM6Rm.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/clickable-upcomings.js";
s.async = true;
document.head.appendChild(s);
```

---

### New Season Badge

Compatible with [Jellyfin-Enhanced](github.com/n00bcodr/Jellyfin-Enhanced) existing badges. Adds a visual badge for series with a new season to make them easier to spot in lists.

![NewBadge](https://i.imgur.com/5b90iIi.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/new-season-badge.js";
s.async = true;
document.head.appendChild(s);
```

---

### Remove HTML Tags in MediaBar 

A small fix for [Media Bar](https://github.com/IAmParadox27/jellyfin-plugin-media-bar) to remove buggy HTML tags from Shows descriptions.

![HTMLMediaBar](https://i.imgur.com/uOToLc3.png)

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/media-bar-plot-fix.js";
s.async = true;
document.head.appendChild(s);
```

---

### Remove Dark Reader extension

[Dark Reader](https://darkreader.org/) is a very popular extension but it causes issues with Jellyfin. 
This script forces the extension to ignore your pages.

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/remove-dark-reader.js";
s.async = true;
document.head.appendChild(s);
```

---

### Fix Plugin Page on Android Mobile App

[Plugin Pages](https://github.com/IAmParadox27/jellyfin-plugin-pages) does not work on android mobile app because of JQuery.
This script loads JQuery then reloads Plugin Pages.

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/plugin-pages-android.js";
s.async = true;
document.head.appendChild(s);
```

---

## All-in-one (JS and CSS)

To get everything in one JS. Convenient but not customizable.

`all.js` loader version:

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/js/all.js";
s.async = true;
document.head.appendChild(s);
```

`combined.min.js` single-file version:

```js
const s = document.createElement("script");
s.src = "https://cdn.jsdelivr.net/gh/Zenrac/Zenrac-jellyfin-scripts@latest/combined.min.js";
s.async = true;
document.head.appendChild(s);
```

## 🤖 AI Assistance

- The banner image at the top was generated with AI.
- Some code was AI-assisted but manually improved, reviewed and tested before use.

## 🤝 Contribution Guidelines

- Contributions are welcome! You can suggest new JS or CSS snippets, improvements to existing ones, or fixes.
- Please make sure your code is compatible with Jellyfin Web Client **v10.11** and **v12.X**.
- Respect existing code style and naming conventions to keep the repository consistent.
- For discussions, ideas, or questions, you can open an issue or join the [Jellyfin Community Discord](https://discord.gg/v7P9CAvCKZ).

## Licence

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.  

