
mytokens = [];
mytokensfolders = [];
tokens_rootfolders = [];
monster_search_filters = {};
encounter_monster_items = {}; // encounterId: SidebarTokenItem[]
cached_monster_items = {}; // monsterId: SidebarTokenItem
aoe_items = [];
open5e_monsters = [];
open5e_next = '';
cached_open5e_items = {};

const AVTT_TOKEN_SORT_ORDER_ID = "avttTokenSortOrder";
const AVTT_TOKEN_SORT_MODE_STORAGE_KEY = "AVTT_TOKEN_SORT_MODE";

function get_token_sort_order_customization() {
    return window.TOKEN_CUSTOMIZATIONS?.find(customization =>
        customization.tokenType === ItemType.TokenSortOrder
        && customization.id === AVTT_TOKEN_SORT_ORDER_ID
    );
}

function get_token_sort_order_data() {
    return get_token_sort_order_customization()?.tokenOptions || {};
}

function compare_token_sort_order(lhs, rhs, order) {
    if (!Array.isArray(order)) {
        return 0;
    }
    const lhsIndex = order.indexOf(lhs.id);
    const rhsIndex = order.indexOf(rhs.id);
    if (lhsIndex >= 0 && rhsIndex >= 0 && lhsIndex !== rhsIndex) {
        return lhsIndex - rhsIndex;
    }
    if ((lhsIndex >= 0) !== (rhsIndex >= 0)) {
        return lhsIndex >= 0 ? -1 : 1;
    }
    return 0;
}

function compare_token_custom_order(lhs, rhs, sortOrder = get_token_sort_order_data()) {
    if (lhs.parentId === rhs.parentId) {
        const parentOrder = sortOrder.folderOrder?.[lhs.parentId];
        const orderResult = compare_token_sort_order(lhs, rhs, parentOrder);
        if (orderResult !== 0) {
            return orderResult;
        }
    }
    return SidebarListItem.sortComparator(lhs, rhs);
}

function update_token_sort_button() {
    const isCustom = window.TOKEN_SORT_MODE === "custom";
    const details = isCustom
        ? {
            title: "Token sort: Custom",
            icon: `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32" style="width:24px;height:24px;display:block;margin:auto;fill:currentColor">
                <path d="M8 5v22m-5-5 5 5 5-5M3 10l5-5 5 5" fill="none" stroke="currentColor" stroke-linecap="butt" stroke-linejoin="miter" stroke-width="3"/>
                <path d="M18 7h11M18 14h7M18 21h11M18 28h7" fill="none" stroke="currentColor" stroke-linecap="butt" stroke-width="3"/>
            </svg>`
        }
        : {
            title: "Token sort: A-Z",
            icon: `<svg aria-hidden="true" width="24" height="24" viewBox="0 0 32 32" style="width:24px;height:24px;display:block;margin:auto;fill:currentColor">
                <text x="2" y="13" fill="currentColor" font-family="Arial, sans-serif" font-size="16" font-weight="700">A</text>
                <text x="2" y="27" fill="currentColor" font-family="Arial, sans-serif" font-size="16" font-weight="700">Z</text>
                <path d="M23 4v20m-6-6 6 6 6-6" fill="none" stroke="currentColor" stroke-linecap="butt" stroke-linejoin="miter" stroke-width="3"/>
            </svg>`
        };
    tokensPanel.header.find(".token-sort-button")
        .attr("title", details.title)
        .attr("aria-label", details.title)
        .html(details.icon);
}

function ensure_token_sort_header_controls() {
    if (tokensPanel.header.find(".expand-collapse-wrapper").length === 0) {
        add_expand_collapse_buttons_to_header(tokensPanel, true);
    }
    const buttonWrapper = tokensPanel.header.find(".expand-collapse-wrapper").first();
    let sortButton = buttonWrapper.find(".token-sort-button");
    if (sortButton.length === 0) {
        sortButton = $(`<button class="token-row-button token-sort-button" style="padding:0"></button>`);
        sortButton.on("click", async function() {
            const wasTokenSortActive = window.reorderState === ItemType.TokenSort;
            if ([ItemType.TokenSort, ItemType.MyToken, ItemType.PC].includes(window.reorderState)) {
                await disable_draggable_change_folder();
            }
            if (wasTokenSortActive) {
                tokensPanel.display_sidebar_loading_indicator("Updating token sort mode");
                await wait_for_sidebar_paint();
            }
            try {
                window.TOKEN_SORT_MODE = window.TOKEN_SORT_MODE === "custom" ? "default" : "custom";
                localStorage.setItem(AVTT_TOKEN_SORT_MODE_STORAGE_KEY, window.TOKEN_SORT_MODE);
                update_token_sort_button();
                redraw_token_list(tokensPanel.header.find("input[name='token-search']").val() || "");
            } finally {
                if (wasTokenSortActive) {
                    tokensPanel.remove_sidebar_loading_indicator();
                }
            }
        });
        buttonWrapper.prepend(sortButton);
    }

    let reorderButton = buttonWrapper.find(".reorder-button");
    if (reorderButton.length === 0) {
        reorderButton = $(`<button class="token-row-button reorder-button" title="Reorder Tokens"><span class="material-icons">reorder</span></button>`);
        reorderButton.on("click", async function() {
            try {
                if (window.reorderState === ItemType.TokenSort) {
                    await disable_draggable_change_folder();
                } else {
                    await enable_draggable_change_folder(ItemType.TokenSort);
                }
            } catch (error) {
                showError(error);
            }
        });
    }
    buttonWrapper.append(reorderButton);
    reorderButton.toggleClass("active", window.reorderState === ItemType.TokenSort);
    update_token_sort_button();
}

function persist_custom_token_sort_order() {
    const rootList = tokensPanel.body.children(".custom-token-list").first();
    if (rootList.length === 0 || !Array.isArray(window.TOKEN_CUSTOMIZATIONS)) {
        return Promise.reject(new Error("Could not save token sort order because the token list is unavailable."));
    }

    const rootOrder = [];
    rootList.children(".sidebar-list-item-row").each(function() {
        rootOrder.push(this.id);
    });

    const folderOrder = {};
    let parentChanged = false;
    [RootFolder.Players.id, RootFolder.MyTokens.id].forEach(rootId => {
        const rootFolder = rootList.children(`#${rootId}`);
        rootFolder.find(".folder-item-list").each(function() {
            const folderList = $(this);
            const parentId = folderList.parent().attr("id");
            const itemIds = [];
            folderList.children(".sidebar-list-item-row").each(function() {
                const item = find_sidebar_list_item($(this));
                if (!item) {
                    console.error("Could not identify token list item while saving custom order", this);
                    return;
                }
                itemIds.push(item.id);

                let customization = find_token_customization(item.type, item.id);
                if (!customization && item.isTypePC()) {
                    customization = TokenCustomization.PC(item.id, {});
                    window.TOKEN_CUSTOMIZATIONS.push(customization);
                }
                if (!customization) {
                    console.error("Could not find token customization while saving custom order", item);
                    return;
                }
                if (customization.parentId !== parentId || customization.rootId !== rootId) {
                    customization.parentId = parentId;
                    customization.rootId = rootId;
                    parentChanged = true;
                }
                item.parentId = parentId;
            });
            folderOrder[parentId] = itemIds;
        });
    });

    const previousOrder = get_token_sort_order_customization()?.tokenOptions;
    if (
        !parentChanged
        && previousOrder
        && JSON.stringify(previousOrder.rootOrder || []) === JSON.stringify(rootOrder)
        && JSON.stringify(previousOrder.folderOrder || {}) === JSON.stringify(folderOrder)
    ) {
        return Promise.resolve();
    }

    let orderCustomization = get_token_sort_order_customization();
    if (!orderCustomization) {
        orderCustomization = TokenCustomization.TokenSortOrder({});
        window.TOKEN_CUSTOMIZATIONS.push(orderCustomization);
    }
    orderCustomization.tokenOptions = {
        ...orderCustomization.tokenOptions,
        rootOrder,
        folderOrder
    };

    return new Promise((resolve, reject) => {
        persist_all_token_customizations(window.TOKEN_CUSTOMIZATIONS, (success, errorType) => {
            if (success) {
                resolve();
            } else {
                reject(new Error(`Failed to save custom token sort order (${errorType || "unknown error"}).`));
            }
        });
    });
}

function persist_pending_token_sort_changes() {
    const hasPendingFolderMoves = !!window.PENDING_TOKEN_FOLDER_MOVES;
    const hasPendingRootOrder = !!window.PENDING_TOKEN_ROOT_ORDER;
    if (!hasPendingFolderMoves && !hasPendingRootOrder) {
        return Promise.resolve();
    }
    if (!Array.isArray(window.TOKEN_CUSTOMIZATIONS)) {
        return Promise.reject(new Error("Could not save token sorting changes because token customizations are unavailable."));
    }

    if (hasPendingRootOrder) {
        const rootList = tokensPanel.body.children(".custom-token-list").first();
        if (rootList.length === 0) {
            return Promise.reject(new Error("Could not save root folder order because the token list is unavailable."));
        }
        const rootOrder = rootList.children(".sidebar-list-item-row").map(function() {
            return this.id;
        }).get();
        const existingOrderCustomization = get_token_sort_order_customization();
        const defaultRootOrder = tokens_rootfolders.map(item => item.id);
        const previousRootOrder = window.PENDING_TOKEN_ROOT_ORDER_BASELINE
            || existingOrderCustomization?.tokenOptions?.rootOrder
            || defaultRootOrder;
        const rootOrderChanged = JSON.stringify(previousRootOrder) !== JSON.stringify(rootOrder);
        if (rootOrderChanged) {
            const orderCustomization = existingOrderCustomization || TokenCustomization.TokenSortOrder({});
            if (!existingOrderCustomization) {
                window.TOKEN_CUSTOMIZATIONS.push(orderCustomization);
            }
            orderCustomization.tokenOptions = {
                ...orderCustomization.tokenOptions,
                rootOrder
            };
        } else {
            window.PENDING_TOKEN_ROOT_ORDER = false;
            window.PENDING_TOKEN_ROOT_ORDER_BASELINE = undefined;
        }
    }

    const hasChangesToSave = hasPendingFolderMoves || !!window.PENDING_TOKEN_ROOT_ORDER;
    if (!hasChangesToSave) {
        return Promise.resolve();
    }
    return new Promise((resolve, reject) => {
        persist_all_token_customizations(window.TOKEN_CUSTOMIZATIONS, (success, errorType) => {
            if (success) {
                window.PENDING_TOKEN_FOLDER_MOVES = false;
                window.PENDING_TOKEN_ROOT_ORDER = false;
                window.PENDING_TOKEN_ROOT_ORDER_BASELINE = undefined;
                resolve();
            } else {
                reject(new Error(`Failed to save token sorting changes (${errorType || "unknown error"}).`));
            }
        });
    });
}

function avttTokensGetThumbnailPrefix() {
    if (typeof avttGetThumbnailPrefix === "function") {
        return avttGetThumbnailPrefix();
    }
    const rawId =
        typeof window !== "undefined" && window && typeof window.PATREON_ID === "string" && window.PATREON_ID
            ? window.PATREON_ID
            : "anonymous";
    const sanitizedId = String(rawId).replace(/[\\/]/g, "_");
    return `thumbnails_${sanitizedId}/`;
}

function avttTokensApplyThumbnailPrefix(path) {
    if (typeof avttApplyThumbnailPrefixToAboveBucket === "function") {
        return avttApplyThumbnailPrefixToAboveBucket(path);
    }
    if (typeof path !== "string") {
        return path;
    }
    const rewritten = path.replace(/^(above-bucket-not-a-url\/([^/]+)\/)(.*)$/i, (match, bucketPrefix, userSegment, rest) => {
        const sanitizedUser = String(userSegment || "anonymous").replace(/[\\\/]/g, "_") || "anonymous";
        const thumbnailFolder = `thumbnails_${sanitizedUser}`;
        const remaining = rest
            .replace(/^thumbnails_[^/]*\//i, "")
            .replace(/^thumbnails\//i, "")
            .replace(/^\/+/, "");
        const base = `${bucketPrefix}${thumbnailFolder}`;
        return remaining ? `${base}/${remaining}` : `${base}/`;
    });
    if (rewritten !== path) {
        return rewritten;
    }
    const thumbnailPrefix = avttTokensGetThumbnailPrefix();
    const cleanedPrefix = thumbnailPrefix.replace(/\/+$/, "");
    return path.replace(/^(above-bucket-not-a-url\/.*?\/)(.*)$/i, (match, bucketPrefix, rest) => {
        const remaining = rest
            .replace(/^thumbnails_[^/]*\//i, "")
            .replace(/^thumbnails\//i, "")
            .replace(/^\/+/, "");
        const base = `${bucketPrefix}${cleanedPrefix}`;
        return remaining ? `${base}/${remaining}` : `${base}/`;
    });
}

async function getOpen5e(results = [], search = ''){
    let ddbMonsterTypes = {
        1: 'Aberration',
        2: 'Beast',
        3: 'Celestial',
        4: 'Construct',
        6: 'Dragon',
        7: 'Elemental',
        8: 'Fey',
        9: 'Fiend',
        10: 'Giant',
        11: 'Humanoid',
        13: 'Monstrosity',
        14: 'Ooze',
        15: 'Plant',
        16: 'Undead'
    }
    const maxCR = (monster_search_filters?.challengeRatingMax) ? convert_challenge_rating_id(monster_search_filters?.challengeRatingMax) : '';
    const minCR = (monster_search_filters?.challengeRatingMin) ? convert_challenge_rating_id(monster_search_filters?.challengeRatingMin) : '';
    const monsterTypes = (monster_search_filters?.monsterTypes) ? monster_search_filters.monsterTypes.map(item=> item = ddbMonsterTypes[item]).toString() : '';
    

    let api_url = `https://api.open5e.com/v2/creatures/?name__icontains=${search}&type=${monsterTypes}&challenge_rating__lte=${maxCR}&challenge_rating__gte=${minCR}&limit=10`

    let jsonData = {}
    await $.getJSON(api_url, function(data){
        jsonData = data;

    });
    for (let i = 0; i < jsonData.results.length; i++) {
        jsonData.results[i] = convert_open5e_monsterData(jsonData.results[i])
    }
    results = results.concat(jsonData.results)
    open5e_monsters = results;
    open5e_next = jsonData.next;
    inject_open5e_monster_list_items(open5e_monsters); 

    return open5e_monsters;
}
async function getGroupOpen5e(keys){
    let api_url = `https://api.open5e.com/v2/creatures/?key__in=${keys}&limit=10`
    let jsonData = {}
    await $.getJSON(api_url, function(data){
        jsonData = data;
    });
    for (let i = 0; i < jsonData.results.length; i++) {
        jsonData.results[i] = convert_open5e_monsterData(jsonData.results[i])
    }
    return jsonData.results;
}
async function getNextOpen5e(results = open5e_monsters, nextPage){ 
    let jsonData = {}
    await $.getJSON(nextPage, function(data){
        jsonData = data;
    });

    results = results.concat(jsonData.results)
    for (let i = 0; i < jsonData.results.length; i++) {
        jsonData.results[i] = convert_open5e_monsterData(jsonData.results[i])
    }
    open5e_monsters = results;
    open5e_next = jsonData.next;
    return open5e_monsters;
}

/** Reads in tokendata, and writes to mytokens and mytokensfolders; marks tokendata objects with didMigrateToMyToken = false; */
function migrate_tokendata() {

    let migratedFolders = [];
    let migratedTokens = [];

    const migrateFolderAtPath = function(oldFolderPath) {
        let currentFolderPath = sanitize_folder_path(oldFolderPath);
        let folder = convert_path(currentFolderPath);
        if (folder.tokens) {
            for(let tokenKey in folder.tokens) {
                let oldToken = folder.tokens[tokenKey];
                if (oldToken.didMigrateToMyToken === true) {
                    // this token has already been migrated no need to migrate it again
                    continue;
                }
                let newToken = {};
                for (let k in oldToken) {
                    let v = oldToken[k];
                    if (k === "data-token-size") {
                        newToken.tokenSize = v;
                    } else if (k === "data-alternative-images") {
                        newToken.alternativeImages = v;
                    } else if (k.startsWith("data-")) {
                        newToken[k.replace("data-", "")] = v;
                    } else {
                        newToken[k] = v;
                    }
                }
                if (newToken.name === undefined) {
                    newToken.name = tokenKey;
                }
                newToken.folderPath = currentFolderPath;
                newToken.image = parse_img(newToken.img);
                delete newToken.img;
                let existing = migratedTokens.find(t => t.name === newToken.name && t.folderPath === newToken.folderPath)
                if (existing !== undefined) {
                    noisy_log("migrate_to_my_tokens not adding duplicate token", newToken);
                } else {
                    noisy_log("migrate_to_my_tokens successfully migrated token", newToken, "from", oldToken);
                    migratedTokens.push(newToken);
                }
                oldToken.didMigrateToMyToken = true;
            }
        }
        if (folder.folders) {
            for (let folderKey in folder.folders) {
                if (folderKey.includes("AboveVTT BUILTIN")) {
                    continue; // not migrating built in tokens
                }
                migratedFolders.push({ name: folderKey, folderPath: currentFolderPath, collapsed: true });
                migrateFolderAtPath(`${currentFolderPath}/${folderKey}`);
            }
        }
    }

    migrateFolderAtPath(RootFolder.Root.path);
    return migrate_convert_mytokens_to_customizations(migratedFolders, migratedTokens);
}

/** erases mytokens and mytokensfolders; marks tokendata objects with didMigrateToMyToken = false; */
function rollback_from_my_tokens() {
    console.warn("rollback_from_my_tokens is no longer supported");
    return;

    console.group("rollback_from_my_tokens");
    tokendata.didMigrateToMyToken = false;
    mytokens = [];
    mytokensfolders = [];
    persist_my_tokens();
    const rollbackFolderAtPath = function(oldFolderPath) {
        let currentFolderPath = sanitize_folder_path(oldFolderPath);
        let folder = convert_path(currentFolderPath);
        noisy_log("attempting to roll back all tokens in folder", currentFolderPath, folder);
        if (folder.tokens) {
            for (let tokenKey in folder.tokens) {
                let oldToken = folder.tokens[tokenKey];
                oldToken.didMigrateToMyToken = false;
                noisy_log("rolling back oldToken", oldToken);
            }
        }
        for (let folderName in folder.folders) {
            let nextFolderPath = `${currentFolderPath}/${folderName}`;
            rollbackFolderAtPath(nextFolderPath);
        }
    };
    rollbackFolderAtPath(RootFolder.Root.path);
    persist_customtokens();
    console.groupEnd();
}

function list_item_from_monster_id(monsterId) {
    let found = cached_monster_items[monsterId];
    if (found === undefined) {
        found = window.monsterListItems.find(i => i.monsterData.id === monsterId);
    }
    if (found === undefined) {
        for (let encounterId in encounter_monster_items) {
            if (found === undefined) {
                let encounterMonsters = encounter_monster_items[encounterId];
                found = encounterMonsters.find(i => i.monsterData.id === monsterId);
            }
        }
    }
    return found;
}

function list_item_from_player_id(playerId) {
    // TODO: use find find_pc_by_player_id here? It would add an "unknown player" to the list. This would be useful when allowing players to guest DM when other players have a private character sheet
    let pc = window.pcs.find(p => p.sheet.includes(playerId));
    if (pc === undefined) return undefined;
    let fullPath = sanitize_folder_path(`${RootFolder.Players.path}/${pc.name}`);
    const pcCustomization = window.TOKEN_CUSTOMIZATIONS.find(d => d.id.includes(playerId))
    if(pcCustomization){
        fullPath = sanitize_folder_path(pcCustomization.fullPath());
    }
    else{
        fullPath = sanitize_folder_path(`${RootFolder.Players.path}/${pc.name}`);
    }
   
    
    return find_sidebar_list_item_from_path(fullPath);
}

function list_item_from_token(placedToken) {
    const itemType = placedToken.options.itemType;
    const itemId = placedToken.options.itemId;
    if (itemType !== undefined && itemId !== undefined) {
        const listItems = [
            ...(window.tokenListItems || []),
            ...(window.monsterListItems || []),
            ...(window.open5eListItems || []),
            ...Object.values(cached_monster_items || {}),
            ...Object.values(cached_open5e_items || {})
        ];
        const matchingItem = listItems.find(item => item.type === itemType && `${item.id}` === `${itemId}`);
        if (matchingItem !== undefined) {
            return matchingItem;
        }
    }

    let listItemPath = placedToken.options.listItemPath;
    if (listItemPath !== undefined && listItemPath.length > 0) {
        // this token was placed after we unified tokens
        return find_sidebar_list_item_from_path(listItemPath);
    }

    if (placedToken.isMonster()) {
        // we can't figure this one out synchronously
        return list_item_from_monster_id(placedToken.options.monster);
    } else if (placedToken.isPlayer()) {
        return list_item_from_player_id(placedToken.options.id);
    } else {
        // need to migrate from the old custom_tokens
        let tokenDataPath = placedToken.options.tokendatapath !== undefined ? placedToken.options.tokendatapath : "";
        let tokenDataName = placedToken.options.tokendataname !== undefined ? placedToken.options.tokendataname : placedToken.options.name;
        if (tokenDataPath.startsWith("/AboveVTT BUILTIN")) {
            let convertedPath = tokenDataPath.replace("/AboveVTT BUILTIN", RootFolder.AboveVTT.path);
            let fullPath = sanitize_folder_path(`${convertedPath}/${tokenDataName}`);
            return find_sidebar_list_item_from_path(fullPath);
        } else {
            let fullPath = sanitize_folder_path(`${RootFolder.MyTokens.path}/${tokenDataPath}/${tokenDataName}`);
            return find_sidebar_list_item_from_path(fullPath);
        }
    }
}

/**
 * Finds a "Builtin Token" that matches the given path
 * @param fullPath {string} the path of the "Builtin Token" you're looking for
 * @returns {undefined|*} the "Builtin Token" object if found; else undefined
 */
function find_builtin_token(fullPath) {
    if (!fullPath.startsWith(RootFolder.AboveVTT.path)) {
        console.warn("find_builtin_token was called with the wrong token type.", fullPath, "should start with", RootFolder.AboveVTT.path);
        return undefined;
    }
    console.group("find_builtin_token");
    let found = builtInTokens.find(t => {
        let dirtyPath = `${RootFolder.AboveVTT.path}${t.folderPath}/${t.name}`;
        let fullTokenPath = sanitize_folder_path(dirtyPath);
        noisy_log("looking for: ", fullPath, dirtyPath, fullTokenPath, fullTokenPath === fullPath, t);
        return fullTokenPath === fullPath;
    });
    noisy_log("found: ", found);
    console.groupEnd();
    return found;
}



/**
 * iterates over all the token sources and replaces window.tokenListItems with new objects.
 * token sources are window.pcs, mytokens, mytokensfolders, and builtInTokens
 */
function rebuild_token_items_list() {
    if (!window.DM) return;

    try {

    //bring old players folder data up to current structure to support players folders
    const playersFolder = window.TOKEN_CUSTOMIZATIONS.find(tc=> tc.id == RootFolder.Players.id)
    if(playersFolder !== undefined){
        playersFolder.parentId = '_';
        playersFolder.rootId = 'playersFolder';
    }


    // Players
    let tokenItems = window.pcs
        .filter(pc => pc.sheet !== undefined && pc.sheet !== "")
        .map(pc => {
            const playerCustomization = window.TOKEN_CUSTOMIZATIONS.find(tc => tc.id == pc.sheet);
            //adjust old data structure
            if([RootFolder.Monsters.id, RootFolder.MyTokens.id].includes(playerCustomization?.parentId))
                playerCustomization.parentId = RootFolder.Players.id;
            if([RootFolder.Monsters.id, RootFolder.MyTokens.id].includes(playerCustomization?.rootId))
                playerCustomization.rootId = RootFolder.Players.id;
            let folderPath = playerCustomization?.folderPath();
            let parentId = playerCustomization?.parentId; 
            const name = playerCustomization?.name() ?? pc.name;
            return SidebarListItem.PC(pc.sheet, name, pc.image, folderPath, parentId);
        });
    // Players Folders
    window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.tokenType === ItemType.Folder && tc.fullPath().startsWith(RootFolder.Players.path))
        .forEach(tc => {
            tokenItems.push(SidebarListItem.Folder(tc.id, tc.folderPath(), tc.name(), tc.tokenOptions.collapsed, tc.parentId, ItemType.PC, tc.color))
        })
    // My Tokens Folders
    window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.tokenType === ItemType.Folder && tc.fullPath().startsWith(RootFolder.MyTokens.path))
        .forEach(tc => {
            tokenItems.push(SidebarListItem.Folder(tc.id, tc.folderPath(), tc.name(), tc.tokenOptions.collapsed, tc.parentId, ItemType.MyToken, tc.color))
        })

    // Encounter Folders
    window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.tokenType === ItemType.Folder && tc.fullPath().startsWith(RootFolder.Encounters.path))
        .forEach(tc => {
            const newFolder = SidebarListItem.Folder(tc.id, tc.folderPath(), tc.name(), tc.tokenOptions.collapsed, tc.parentId, ItemType.Encounter, tc.color)
            if(tc.encounterData != undefined)
                newFolder.encounterData = tc.encounterData;
            tokenItems.push(newFolder);
        })

    // My Tokens
    window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.tokenType === ItemType.MyToken)
        .forEach(tc => tokenItems.push(SidebarListItem.MyToken(tc)))

    // AboveVTT Tokens
    let allBuiltinPaths = builtInTokens
        .filter(item => item.folderPath !== RootFolder.Root.path && item.folderPath !== "" && item.folderPath !== undefined)
        .map(item => item.folderPath);
    let builtinPaths = [...new Set(allBuiltinPaths)];
    for (let i = 0; i < builtinPaths.length; i++) {
        let path = builtinPaths[i];
        let pathComponents = path.split("/");
        let folderName = pathComponents.pop();
        let folderPath = pathComponents.join("/");
        let builtinFolderPath = sanitize_folder_path(`${RootFolder.AboveVTT.path}/${folderPath}`);
        tokenItems.push(
            SidebarListItem.Folder(path_to_html_id(builtinFolderPath, folderName),
                builtinFolderPath,
                folderName,
                true,
            builtinFolderPath === RootFolder.AboveVTT.path ? RootFolder.AboveVTT.id : path_to_html_id(builtinFolderPath),
              ItemType.BuiltinToken
            )
        );
    }
    for (let i = 0; i < builtInTokens.length; i++) {
        tokenItems.push(SidebarListItem.BuiltinToken(builtInTokens[i]));
    }

    // Encounters and Encounter Monsters
    for (const encounterId in window.EncounterHandler.encounters) {
        let encounter = window.EncounterHandler.encounters[encounterId];
        if (encounter.name === "AboveVTT") continue; // don't display our backing encounter
        tokenItems.push(SidebarListItem.Encounter(encounter));
        // encounter_monster_items[encounterId]?.forEach(monsterItem => tokenItems.push(monsterItem));
    }

    window.tokenListItems = tokenItems.concat(aoe_items);
    rebuild_ddb_npcs();
    update_token_folders_remembered_state();

    } catch (error) {

        console.error("rebuild_token_items_list caught an unexpected error", error);
    }

    if (window.reorderState === ItemType.PC || window.reorderState === ItemType.MyToken || window.reorderState === ItemType.TokenSort) {
        enable_draggable_change_folder(window.reorderState).catch(showError);
    }
}

/**
 * replaces window.monsterListItems with a list of items where the item.name matches the searchTerm (case-insensitive)
 * @param searchTerm {string} the search term that the user typed into the search input
 */
function filter_token_list(searchTerm) {

    if (typeof searchTerm !== "string") {
        searchTerm = "";
    }

    noisy_log("filter_token_list searchTerm", searchTerm)
    $('.custom-token-list').hide();
    redraw_token_list(searchTerm, true, true);

    if (searchTerm.length > 0) {
        let allFolders = tokensPanel.body.find(".folder");
        allFolders.removeClass("collapsed"); // auto expand all folders
        for (let i = 0; i < allFolders.length; i++) {
            let currentFolder = $(allFolders[i]);
            if (matches_full_path(currentFolder, RootFolder.Monsters.path) || matches_full_path(currentFolder, RootFolder.Open5e.path) ) {
                // we always want the monsters folder to be open when searching
                continue;
            }
            let nonFolderDescendents = currentFolder.find(".sidebar-list-item-row:not(.folder)");
            if (nonFolderDescendents.length === 0) {
                // hide folders without results in them
                currentFolder.hide();
            }
        }
    }

    noisy_log("filter_token_list about to call inject_monster_tokens");

    window.monsterListItems = []; // don't let this grow unbounded
    window.open5eListItems = [];
    open5e_monsters = [];
    inject_monster_tokens(searchTerm, 0);
    getOpen5e(open5e_monsters, searchTerm);
    $('.custom-token-list').show();
}

/**
 * Calls the DDB API to search for monsters matching the given searchTerm and injects the results into the sidebar panel
 * @param searchTerm {string} the search term that the user typed into the search input
 * @param skip {number} the pagination offset. This function will inject a "Load More" button with the skip details embedded. You don't need to pass anything for this.
 */
function inject_monster_tokens(searchTerm, skip, addedList=[]) {
    noisy_log("inject_monster_tokens about to call search_monsters");
    const monsterFolderTitle = $('#monstersFolder>.sidebar-list-item-row-item:first-of-type .sidebar-list-item-row-details-title');
    if(monsterFolderTitle.find('.beholder-dm-screen').length==0){
        const beholderSvg = $(`<svg class="beholder-dm-screen loading-status-indicator__svg animate" viewBox="0 0 285 176" fill="none" xmlns="http://www.w3.org/2000/svg" style="width: 50px;position: absolute;padding: 0px;display: inline;left: 110px;top: 2px;"><defs><path id="beholder-eye-move-path" d="M0 0 a 15 5 0 0 0 15 0 a 15 5 0 0 1 -15 0 z"></path><clipPath id="beholder-eye-socket-clip-path"><path id="eye-socket" fill-rule="evenodd" clip-rule="evenodd" d="M145.5 76c-8.562 0-15.5-7.027-15.5-15.694 0-8.663 6.938-1.575 15.5-1.575 8.562 0 15.5-7.088 15.5 1.575C161 68.973 154.062 76 145.5 76z"></path></clipPath></defs><g class="beholder-dm-screen__beholder"><path fill-rule="evenodd" clip-rule="evenodd" d="M145.313 77.36c-10.2 0-18.466-8.27-18.466-18.47 0-10.197 8.266-1.855 18.466-1.855 10.199 0 18.465-8.342 18.465 1.855 0 10.2-8.266 18.47-18.465 18.47m59.557 4.296l-.083-.057c-.704-.5-1.367-1.03-1.965-1.59a12.643 12.643 0 0 1-1.57-1.801c-.909-1.268-1.51-2.653-1.859-4.175-.355-1.521-.461-3.179-.442-4.977.007-.897.049-1.835.087-2.827.038-.995.079-2.032.053-3.194-.031-1.158-.11-2.445-.519-3.97a10.494 10.494 0 0 0-1.014-2.43 8.978 8.978 0 0 0-1.938-2.32 9.64 9.64 0 0 0-2.468-1.54l-.314-.137-.299-.114-.609-.212c-.382-.105-.787-.227-1.151-.298-1.495-.315-2.819-.383-4.065-.39-1.248-.004-2.407.087-3.534.2a56.971 56.971 0 0 0-3.18.44c-6.271.646-12.648 1.559-13.689-.837-1.079-2.487-3.35-8.058 3.115-12.19 4.076.154 8.141.347 12.179.62 1.461.098 2.914.212 4.36.34-4.614.924-9.314 1.7-14.019 2.43h-.015a2.845 2.845 0 0 0-2.388 3.066 2.84 2.84 0 0 0 3.088 2.574c5.125-.462 10.25-.973 15.416-1.696 2.592-.378 5.17-.776 7.88-1.42a29.7 29.7 0 0 0 2.108-.59c.181-.06.363-.117.56-.193.197-.072.378-.136.594-.227.208-.09.405-.17.643-.291l.345-.174.394-.235c.064-.042.124-.076.196-.125l.235-.174.235-.174.117-.099.148-.136c.098-.094.189-.189.283-.287l.137-.152a3.44 3.44 0 0 0 .166-.22c.114-.154.224-.317.318-.484l.072-.125.038-.064.042-.09a5.06 5.06 0 0 0 .367-1.154c.045-.308.06-.63.045-.944a4.322 4.322 0 0 0-.042-.458 5.19 5.19 0 0 0-.386-1.207 5.356 5.356 0 0 0-.499-.799l-.091-.117-.072-.083a5.828 5.828 0 0 0-.303-.318l-.155-.151-.083-.076-.057-.05a9.998 9.998 0 0 0-.503-.382c-.152-.102-.28-.178-.424-.265l-.205-.124-.181-.091-.36-.186a18.713 18.713 0 0 0-.643-.28l-.591-.23c-1.521-.538-2.853-.856-4.197-1.159a83.606 83.606 0 0 0-3.951-.772c-2.604-.45-5.185-.829-7.763-1.166-4.273-.564-8.531-1.029-12.785-1.46 0-.004-.004-.004-.004-.004a38.55 38.55 0 0 0-4.81-3.1v-.004c.397-.223.965-.424 1.688-.549 1.135-.208 2.551-.242 4.05-.185 3.024.11 6.366.59 10.022.662 1.832.02 3.781-.056 5.84-.56a12.415 12.415 0 0 0 3.081-1.188 10.429 10.429 0 0 0 2.702-2.135 2.841 2.841 0 0 0-3.774-4.205l-.208.152c-.825.594-1.76.87-2.956.942-1.188.068-2.566-.09-4.004-.367-2.907-.553-6.003-1.556-9.5-2.32-1.763-.371-3.644-.7-5.802-.73a16.984 16.984 0 0 0-3.455.298 13.236 13.236 0 0 0-3.774 1.333 13.065 13.065 0 0 0-3.376 2.615 14.67 14.67 0 0 0-1.646 2.154h-.004a41.49 41.49 0 0 0-8.436-.863c-1.518 0-3.017.079-4.489.238-1.79-1.563-3.444-3.198-4.833-4.913a21.527 21.527 0 0 1-1.4-1.903 15.588 15.588 0 0 1-1.094-1.893c-.606-1.241-.905-2.422-.893-3.22a3.38 3.38 0 0 1 .038-.55c.034-.155.06-.31.121-.446.106-.273.276-.534.571-.776.579-.496 1.681-.81 2.884-.689 1.207.114 2.487.629 3.615 1.476 1.135.848 2.111 2.044 2.868 3.444l.038.076a2.848 2.848 0 0 0 3.471 1.329 2.843 2.843 0 0 0 1.714-3.641c-.768-2.135-1.96-4.235-3.675-6.003-1.71-1.76-3.924-3.18-6.502-3.872a12.604 12.604 0 0 0-4.076-.416 11.248 11.248 0 0 0-4.284 1.128 10.405 10.405 0 0 0-3.702 3.054c-.499.655-.901 1.37-1.237 2.104-.318.73-.568 1.488-.731 2.237-.337 1.503-.356 2.96-.238 4.315.125 1.362.405 2.63.764 3.822.36 1.196.803 2.317 1.298 3.373a31.9 31.9 0 0 0 1.605 3.043c.458.768.935 1.506 1.427 2.233h-.004a39.13 39.13 0 0 0-4.515 2.384c-3.111-.344-6.2-.76-9.242-1.294-2.033-.364-4.043-.769-6.007-1.26-1.96-.485-3.876-1.045-5.662-1.726a24.74 24.74 0 0 1-2.528-1.102c-.772-.393-1.48-.829-1.987-1.234a4.916 4.916 0 0 1-.56-.507c-.02-.015-.03-.03-.046-.045.288-.28.761-.621 1.314-.905.719-.382 1.566-.711 2.456-.984 1.79-.556 3.762-.9 5.76-1.098l.046-.007a2.843 2.843 0 0 0 2.547-2.805 2.846 2.846 0 0 0-2.824-2.868c-2.301-.02-4.628.11-7.028.567-1.2.231-2.418.538-3.671 1.022-.628.246-1.26.526-1.911.901a10.12 10.12 0 0 0-1.96 1.446c-.648.62-1.307 1.438-1.757 2.524-.114.261-.197.56-.284.844a7.996 7.996 0 0 0-.166.909c-.061.609-.05 1.237.049 1.809.189 1.162.632 2.12 1.109 2.891a11.265 11.265 0 0 0 1.529 1.942c1.056 1.082 2.127 1.88 3.194 2.6a33.287 33.287 0 0 0 3.21 1.855c2.142 1.093 4.284 1.979 6.434 2.774a98.121 98.121 0 0 0 6.464 2.112c.511.147 1.018.291 1.529.435a36.8 36.8 0 0 0-4.458 7.089v.004c-1.908-2.014-3.876-3.997-6.022-5.931a52.386 52.386 0 0 0-3.471-2.888 31.347 31.347 0 0 0-2.028-1.408 17.575 17.575 0 0 0-2.574-1.378 11.177 11.177 0 0 0-1.888-.616c-.761-.16-1.73-.31-3.02-.107a6.543 6.543 0 0 0-1.007.254 6.508 6.508 0 0 0-2.79 1.84 6.7 6.7 0 0 0-.594.783c-.083.129-.174.269-.238.39a7.248 7.248 0 0 0-.681 1.692 9.383 9.383 0 0 0-.3 2.02c-.022.584 0 1.09.038 1.568.084.953.231 1.786.401 2.577l.39 1.764c.027.14.065.268.087.408l.057.428.121.855.065.428.033.443.072.886c.061.586.061 1.196.076 1.801.05 2.426-.11 4.92-.435 7.407a50.6 50.6 0 0 1-1.503 7.35c-.17.594-.367 1.17-.548 1.76a55.283 55.283 0 0 1-.632 1.684l-.352.791c-.061.129-.114.276-.178.39l-.193.356-.186.355c-.064.121-.129.246-.193.326-.129.185-.257.375-.378.575l-.303.485a2.813 2.813 0 0 0 4.462 3.387c.295-.322.59-.655.878-.988.155-.17.265-.333.382-.496l.349-.488.344-.492c.117-.166.2-.325.303-.492l.583-.98a53.92 53.92 0 0 0 1.018-1.964c.295-.659.61-1.321.89-1.984a58.231 58.231 0 0 0 2.69-8.114 58.405 58.405 0 0 0 1.51-8.493c.068-.73.152-1.454.167-2.203l.045-1.12.02-.56-.012-.568-.004-.205c.167.186.333.371.496.557 1.608 1.84 3.179 3.838 4.708 5.889a181.94 181.94 0 0 1 4.481 6.328c.14.2.311.428.477.617.284.33.594.62.924.874 0 .216.003.424.015.636-2.661 2.861-5.265 5.821-7.748 9.034-1.567 2.06-3.096 4.19-4.485 6.715-.685 1.267-1.347 2.645-1.854 4.363-.246.879-.454 1.851-.496 3.02l-.007.44.022.473c.012.159.02.314.038.477.023.166.05.337.076.503.113.666.333 1.385.65 2.07.16.337.356.67.557.992.212.299.44.613.681.878a8.075 8.075 0 0 0 1.54 1.328c1.05.697 2.04 1.06 2.938 1.31 1.79.466 3.292.519 4.723.507 2.842-.053 5.367-.48 7.853-.98 4.943-1.022 9.618-2.434 14.243-3.948a2.845 2.845 0 0 0 1.911-3.236 2.842 2.842 0 0 0-3.323-2.267h-.015c-4.648.878-9.322 1.635-13.864 1.965-2.252.155-4.511.208-6.46-.027a10.954 10.954 0 0 1-1.685-.322c.004-.015.012-.026.015-.037.133-.273.322-.606.534-.954.235-.36.477-.73.768-1.117 1.14-1.548 2.619-3.164 4.183-4.723a83.551 83.551 0 0 1 2.585-2.468 35.897 35.897 0 0 0 2.312 4.16c.125.2.261.405.397.602 3.747-.413 7.415-1.06 10.356-1.617l.037-.007a7.47 7.47 0 0 1 8.702 5.957 7.491 7.491 0 0 1-4.724 8.38C132.172 94.372 138.542 96 145.313 96c20.358 0 37.087-14.708 38.994-33.514.193-.05.386-.098.576-.144a23.261 23.261 0 0 1 2.354-.458c.726-.102 1.393-.14 1.847-.125.125-.004.193.015.299.012.03.003.064.007.098.007h.053c.008.004.015.004.027.004.106 0 .094-.019.09-.068-.007-.05-.022-.125.019-.117.038.007.125.083.216.26.087.19.186.443.269.761.079.33.159.69.219 1.102.129.806.216 1.745.307 2.725.091.984.178 2.02.306 3.1.262 2.138.682 4.435 1.533 6.683.837 2.245 2.154 4.406 3.812 6.15.825.871 1.725 1.655 2.66 2.336.943.677 1.919 1.26 2.911 1.782a2.848 2.848 0 0 0 3.641-.874 2.848 2.848 0 0 0-.674-3.966" fill="#0398F3"></path><g clip-path="url(#beholder-eye-socket-clip-path)"><circle cx="137.5" cy="60" r="7" fill="#1B9AF0"><animateMotion dur="2.3s" repeatCount="indefinite"><mpath xlink:href="#beholder-eye-move-path"></mpath></animateMotion></circle></g></g><g class="beholder-dm-screen__screen"><path fill="#EAEEF0" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="M76 76h136v97H76z"></path><path d="M218 170.926V74.282l64-35.208v96.644l-64 35.208zM70 171.026V74.318L3 38.974v96.708l67 35.344z" fill="#F3F6F9" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"></path></g></svg>`);
        monsterFolderTitle.append(beholderSvg);
    }

    search_monsters(searchTerm, skip, function (monsterSearchResponse) {
        let listItems = addedList;
        let remainderItems = 0;
        const sourceList = {};
        const sourceCategory = window.ddbConfigJson.sources.map((s) => {
            sourceList[s.id] = s.sourceCategoryId;
        });
        for (let i = 0; i < monsterSearchResponse.data.length; i++) {
            if(listItems.length == 10){
                remainderItems = 100 - i;
                break;
            }
            let m = monsterSearchResponse.data[i];
            let item = SidebarListItem.Monster(m)
            if(window.ownedMonstersOnly && !item.monsterData.isReleased && item.monsterData.homebrewStatus == 0){
                continue;   
            }

            
            if(Array.isArray(window.sourceCategoryMonsterFilter) && window.sourceCategoryMonsterFilter.length>0){

                const sourceIdMap = item.monsterData.sources.map(s => { return sourceList[s.sourceId] })
                const set = new Set(window.sourceCategoryMonsterFilter);
                const hasMatch = sourceIdMap.some(value => set.has(`${value}`) || set.has(value)); 
                if(!hasMatch)
                    continue;
            }
                

            window.monsterListItems.push(item);
            listItems.push(item);
        }
        noisy_log("search_monsters converted", listItems);
        let monsterFolder = find_html_row_from_path(RootFolder.Monsters.path, tokensPanel.body);
        if(listItems.length < 10 && monsterSearchResponse.pagination.total > (monsterSearchResponse.pagination.skip + 100)){
           inject_monster_tokens(searchTerm, skip + 100, listItems);
        }
        else{
            inject_monster_list_items(listItems);
            if (searchTerm.length > 0) {
                monsterFolder.removeClass("collapsed");
            }     
            noisy_log("search_monster pagination ", monsterSearchResponse.pagination.total, monsterSearchResponse.pagination.skip, monsterSearchResponse.pagination.total > monsterSearchResponse.pagination.skip);
            monsterFolder.find(".load-more-button").remove();
            if (monsterSearchResponse.pagination.total > (monsterSearchResponse.pagination.skip - remainderItems + 100)) {
                // add load more button
                let loadMoreButton = $(`<button class="ddbeb-button load-more-button" data-skip="${monsterSearchResponse.pagination.skip}">Load More</button>`);
                loadMoreButton.click(function(loadMoreClickEvent) {
                    noisy_log("load more!", loadMoreClickEvent);
                    let previousSkip = parseInt($(loadMoreClickEvent.currentTarget).attr("data-skip"));
                    inject_monster_tokens(searchTerm, previousSkip - remainderItems + 100);
                });
                monsterFolder.find(`> .folder-item-list`).append(loadMoreButton);
            }
            monsterFolderTitle.find('.beholder-dm-screen').remove();
        }   
    });
}

function inject_monster_list_items(listItems) {
    let monsterFolder = find_html_row_from_path(RootFolder.Monsters.path, tokensPanel.body);
    if (monsterFolder === undefined || monsterFolder.length === 0) {
        console.warn("inject_monster_list_items failed to find the monsters folder");
        return;
    }
    let list = monsterFolder.find(`> .folder-item-list`);
    for (let i = 0; i < listItems.length; i++) {
        let item = listItems[i];
        let row = build_sidebar_list_row(item);
        enable_draggable_token_creation(row);
        list.append(row);
    }
}

function inject_open5e_monster_list_items(listItems = open5e_monsters) {
    let monsterFolder = find_html_row_from_path(RootFolder.Open5e.path, tokensPanel.body);
    if (monsterFolder === undefined || monsterFolder.length === 0) {
        console.warn("inject_monster_list_items failed to find the monsters folder");
        return;
    }
    let list = monsterFolder.find(`> .folder-item-list`);
    for (let i = 0; i < listItems.length; i++) {
        let item = SidebarListItem.open5eMonster(listItems[i]);
        window.open5eListItems.push(item);
        let row = build_sidebar_list_row(item);
        enable_draggable_token_creation(row);
        list.append(row);
    }
    if(open5e_next){
        // add load more button
        let loadMoreButton = $(`<button class="ddbeb-button open5e-load-more load-more-button">Load More</button>`);
        loadMoreButton.click(async function(loadMoreClickEvent) {
            noisy_log("load more!", loadMoreClickEvent);   
            open5e_monsters = await getNextOpen5e(open5e_monsters, open5e_next);
            $('.open5e-load-more').remove();
            monsterFolder.find('.folder-item-list').empty();
            inject_open5e_monster_list_items(open5e_monsters);
        });
        
        monsterFolder.find(`> .folder-item-list`).append(loadMoreButton);
    }

}

/** Called on startup. It reads from localStorage, and initializes all the things needed for the TokensPanel to function properly */
function init_tokens_panel() {
    console.log("init_tokens_panel");
    const savedTokenSortMode = localStorage.getItem(AVTT_TOKEN_SORT_MODE_STORAGE_KEY);
    window.TOKEN_SORT_MODE = savedTokenSortMode === "custom" ? "custom" : "default";

    tokens_rootfolders = [
        SidebarListItem.Folder(RootFolder.Players.id, RootFolder.Root.path, RootFolder.Players.name, false, path_to_html_id(RootFolder.Root.path), ItemType.PC),
        SidebarListItem.Folder(RootFolder.Monsters.id, RootFolder.Root.path, RootFolder.Monsters.name, false, path_to_html_id(RootFolder.Root.path), ItemType.Monster),
        SidebarListItem.Folder(RootFolder.Open5e.id, RootFolder.Root.path, RootFolder.Open5e.name, false, path_to_html_id(RootFolder.Root.path), ItemType.Open5e),
        SidebarListItem.Folder(RootFolder.MyTokens.id, RootFolder.Root.path, RootFolder.MyTokens.name, false, path_to_html_id(RootFolder.Root.path), ItemType.MyToken),
        SidebarListItem.Folder(RootFolder.AboveVTT.id, RootFolder.Root.path, RootFolder.AboveVTT.name, false, path_to_html_id(RootFolder.Root.path), ItemType.BuiltinToken),
        SidebarListItem.Folder(RootFolder.DDB.id, RootFolder.Root.path, RootFolder.DDB.name, false, path_to_html_id(RootFolder.Root.path), ItemType.DDBToken),
        SidebarListItem.Folder(RootFolder.Encounters.id, RootFolder.Root.path, RootFolder.Encounters.name, false, path_to_html_id(RootFolder.Root.path), ItemType.Encounter),
        SidebarListItem.Folder(RootFolder.Aoe.id, RootFolder.Root.path, RootFolder.Aoe.name, false, path_to_html_id(RootFolder.Root.path), ItemType.Aoe)
    ];

    aoe_items = [
        SidebarListItem.Aoe("square", 1, "acid"),
        SidebarListItem.Aoe("circle", 1, "acid"),
        SidebarListItem.Aoe("cone", 1, "acid"),
        SidebarListItem.Aoe("line", 1, "acid")
    ]
    hiddenFolderItems = (JSON.parse(localStorage.getItem(`${window.gameId}.hiddenFolderItems`)) != null) ? JSON.parse(localStorage.getItem(`${window.gameId}.hiddenFolderItems`)) : [];


    if(localStorage.getItem('MyTokens') != null){
        mytokens = $.parseJSON(localStorage.getItem('MyTokens'));
    }
    if(localStorage.getItem('MyTokensFolders') != null){
        mytokensfolders = $.parseJSON(localStorage.getItem('MyTokensFolders'));
    }
    if(localStorage.getItem('CustomTokens') != null){
        tokendata=$.parseJSON(localStorage.getItem('CustomTokens'));
    }
    $("#switch_tokens").click()


    migrate_tokendata(tokendata);
    migrate_token_customizations();
    rebuild_token_items_list();

    let header = tokensPanel.header;
    // TODO: remove this warning once tokens are saved in the cloud
    tokensPanel.updateHeader("Tokens");
    add_expand_collapse_buttons_to_header(tokensPanel, true);
    ensure_token_sort_header_controls();

    let searchInput = $(`<input name="token-search" type="search" style="width:93%;margin:2%" placeholder="search tokens">`);
    searchInput.off("input").on("input", mydebounce(() => {
        let textValue = tokensPanel.header.find("input[name='token-search']").val();
        filter_token_list(textValue);
    }, 500));
    searchInput.off("keyup").on('keyup', function(event) {
        if (event.key === "Escape") {
            $(event.target).blur();
        }
    });
    header.append(searchInput);

    register_token_row_context_menu();          // context menu for each row
    register_custom_token_image_context_menu(); // context menu for images within the customization modal

    read_local_monster_search_filters();

    window.monsterListItems = []; // don't let this grow unbounded
    window.open5eListItems = [];
}


function redraw_token_list_item(item){
    const row = build_sidebar_list_row(item);
    let oldRow = $(`#${item.id}`);
    if (oldRow.length === 0) {
        oldRow = find_html_row_from_path(item.fullPath(), tokensPanel.body)
    }
    $(oldRow).replaceWith(row);
    enable_draggable_token_creation(row);
}

/**
 * clears and redraws the list of tokens in the sidebar
 * @param searchTerm {string} the search term used to filter the list of tokens
 * @param enableDraggable {boolean} whether or not to make items draggable. Defaults to true
 */
function redraw_token_list(searchTerm, enableDraggable = true, leaveEmpty=false) {
    if (!window.DM) return;
    if (!window.tokenListItems) {
        // don't do anything on startup
        return;
    }
   
    update_token_folders_remembered_state();
    let list = $(`<div class="custom-token-list"></div>`);
    tokensPanel.body.find('.custom-token-list').remove();
    tokensPanel.body.append(list);

    let nameFilter = "";
    if (searchTerm !== undefined && typeof searchTerm === "string") {
        nameFilter = searchTerm.toLowerCase();
    }
    const tokenSortOrder = get_token_sort_order_data();

    // first let's add our root folders
    let rootFolders = tokens_rootfolders.slice();
    const rootOrder = tokenSortOrder.rootOrder;
    rootFolders.sort((lhs, rhs) =>
        compare_token_sort_order(lhs, rhs, rootOrder)
        || tokens_rootfolders.indexOf(lhs) - tokens_rootfolders.indexOf(rhs)
    );
    for (let i = 0; i < rootFolders.length; i++) {
        let row = build_sidebar_list_row(rootFolders[i]);
        list.append(row);
    }

    // now let's add all other folders without filtering by searchTerm because we need the folder to exist in order to add items into it
    window.tokenListItems
        .filter(item => item.isTypeFolder())
        .sort((lhs, rhs) => {
            if (window.TOKEN_SORT_MODE === "custom") {
                const depthDifference = lhs.folderDepth() - rhs.folderDepth();
                if (depthDifference !== 0) {
                    return depthDifference;
                }
                return compare_token_custom_order(lhs, rhs, tokenSortOrder);
            }
            return SidebarListItem.folderDepthComparator(lhs, rhs);
        })
        .forEach(item => {
            let row = build_sidebar_list_row(item);

            if(item.encounterData?.tokenItems != undefined){
                for(let i in item.encounterData.tokenItems){
                    if(item.encounterData.tokenItems[i].type != 'pc'){
                        if(item.encounterData.tokenItems[i].quantity != undefined){
                            for(let j = 0; j<item.encounterData.tokenItems[i].quantity; j++){
                                const newRow = build_sidebar_list_row(SidebarListItem.fromJson(item.encounterData.tokenItems[i]));
                                row.find('.folder-item-list').append(newRow);
                            }
                        }
                        else{
                            const newRow = build_sidebar_list_row(SidebarListItem.fromJson(item.encounterData.tokenItems[i]));
                            row.find('.folder-item-list').append(newRow);
                        }
                    }
                    
                }

            }

            $(`#${item.parentId} > .folder-item-list`).append(row);

            // find_html_row_from_path(item.folderPath, list).find(` > .folder-item-list`).append(row);
        });

    // now let's add all the other items
    window.tokenListItems
        .filter(item =>
            !item.isTypeFolder() // we already added all folders so don't include them in this loop
            && item.nameOrContainingFolderMatches(nameFilter)
        )
        .sort(window.TOKEN_SORT_MODE === "custom"
            ? (lhs, rhs) => compare_token_custom_order(lhs, rhs, tokenSortOrder)
            : SidebarListItem.sortComparator)
        .forEach(item => {
            let row = build_sidebar_list_row(item);
            if (enableDraggable === true && !item.isTypeEncounter()) {
                enable_draggable_token_creation(row);
            }

            if ($(`#${item.parentId}`).length) {
                $(`#${item.parentId} > .folder-item-list`).append(row);
                return;
            }
            if(item.isTypeMyToken()){
                $(`#myTokensFolder > .folder-item-list`).append(row);
                item.parentId = "myTokensFolder";
                const customization = find_token_customization(item.type, item.id)
                customization.parentId = item.parentId;
                return;
            }
            // find_html_row_from_path(item.folderPath, list).find(` > .folder-item-list`).append(row);
        });
    

    update_pc_token_rows();
    inject_encounter_monsters();
    if(!leaveEmpty){
        inject_monster_tokens(nameFilter);
        inject_open5e_monster_list_items();
    }

    if(!$('.reveal-hidden-button').hasClass('clicked')){
        $(".sidebar-panel-content").find(".sidebar-panel-body .hidden-sidebar-item").toggleClass("temporary-visible", false);
    }
    else{
        $(".sidebar-panel-content").find(".sidebar-panel-body .hidden-sidebar-item").toggleClass("temporary-visible", true);
    }  
}

function get_helper_size(draggedItem){
    const tokenSize = token_size_for_item(draggedItem);
    const width = Math.round(window.CURRENT_SCENE_DATA.hpps) * tokenSize;
    const height = Math.round(window.CURRENT_SCENE_DATA.vpps) * tokenSize;
    const helperWidth = width / (1.0 / window.ZOOM);
    const helperHeight = height / (1.0 / window.ZOOM);
    return [helperWidth, helperHeight]
}
/**
 * Enables dragging the given html and dropping it on a scene to create a token.
 * The given html MUST be a decendent of an item marked with the class .list-item-identifier which is set by calling {set_full_path}
 * @param html {*|jQuery|HTMLElement} the html that corresponds to an item (like a row in the list of tokens)
 * @param specificImage {string} the url of the image to use. If nothing is provided, an image will be selected at random from the token's specified alternative-images.
 */
async function enable_draggable_token_creation(html, specificImage = undefined, highPriority = false) {
    if(specificImage && specificImage.startsWith('above-bucket-not-a-url')){
        specificImage = await getAvttStorageUrl(avttTokensApplyThumbnailPrefix(specificImage), highPriority)
    }
    $(document).off('click.clearSelectTokens').on('click.clearSelectTokens', function(e) {
        if(!$(e.target).closest('#tokens-panel').length){
            $('#tokens-panel .selected').toggleClass('selected', false);
        }
    })
    html.draggable({
        appendTo: "body",
        zIndex: 100000,
        cursorAt: {top: 0, left: 0},
        cancel: '.token-row-gear, .change-token-image-item, #context-menu-layer',
        distance: 25,
        helper: function(event) {
            noisy_log("enable_draggable_token_creation helper");
            let draggedRow = $(event.target).closest(".list-item-identifier");
            let isPlayerSheetAoe = false
            let playerAoe = undefined
            if (draggedRow.hasClass("above-aoe")){
                // this dragged item is a player sheet aoe button. look up teh shape in the sidepanel
                isPlayerSheetAoe = true
                // copy the dragged row before replacing it with the sidepanel row
                playerAoe = draggedRow.clone()
                draggedRow = find_html_row_from_path(draggedRow.attr("data-full-path"), tokensPanel.body)
            }
            let helper
            if ($(event.target).hasClass("list-item-identifier")) {
                draggedRow = $(event.target);
            }
            let draggedItem = find_sidebar_list_item(draggedRow);
            if (!draggedItem.isTypeAoe()) {
                let draggedItem = find_sidebar_list_item(draggedRow);
                let helper = draggedRow.find(".token-image").clone();
                if (specificImage !== undefined) {
                    helper.attr("src", specificImage);
                } else {      
                    let src = random_image_for_item(draggedItem);
                    if(draggedItem.type == ItemType.PC && find_token_customization(draggedItem.type, draggedItem.id)?.tokenOptions?.defaultImage == undefined){
                        src = window.all_token_objects?.[draggedItem.id]?.options?.imgsrc || src;
                    }  
                    helper.attr("data-src", src);
                    if (src.startsWith('above-bucket-not-a-url')) {
                        getAvttStorageUrl(avttTokensApplyThumbnailPrefix(src)).then((url) => {
                            helper.attr("src", url);
                        })
                    }
                    else{
                        helper.attr("src", src);
                    }
                }
                helper.addClass("draggable-token-creation");
                return helper;
            }

            let [helperWidth, helperHeight] = get_helper_size(draggedItem)

            // update the token menu with the dragged out of the modal
            if (draggedRow.closest(".sidebar-modal").length > 0) {
                draggedItem.style = draggedRow.attr("data-style").replaceAll("aoe-style-", "");
                draggedItem.size = parseInt($("#aoe_feet_height").val()) / window.CURRENT_SCENE_DATA.fpsq;
                redraw_token_list_item(draggedItem);
            }

            helper = draggedRow.find("[data-img]").clone();
            [helperWidth, helperHeight] = get_helper_size(draggedItem)

            if (isPlayerSheetAoe) {
                let aoeItem = SidebarListItem.Aoe(
                    $(playerAoe).attr("data-shape"),
                    $(playerAoe).attr("data-size"),
                    $(playerAoe).attr("data-style")
                )
                $(helper).attr("data-style", aoeItem.style);
                $(helper).attr("data-size", aoeItem.size);
                $(helper).attr("class", `aoe-token-tileable aoe-style-${aoeItem.style} aoe-shape-${aoeItem.shape}`);
                [helperWidth, helperHeight] = get_helper_size(aoeItem);
                $(helper).attr("data-name-override", $(playerAoe).attr("data-name"));
            } else {
                const style = draggedRow.attr("data-style");
                const shape = draggedRow.attr("data-shape");
                $(helper).attr("data-style", style);
                $(helper).attr("data-shape", shape);
                $(helper).attr("data-size", draggedRow.attr("data-size"));
                $(helper).attr("class", build_aoe_class_name(style, shape, ""));
            }

             // perform specific resizing based on shape
             if (draggedItem.shape === "circle"){
                helperWidth = helperWidth * 2
                helperHeight = helperHeight * 2
            }
            else if (draggedItem.shape === "line"){
                helperWidth = Math.round(window.CURRENT_SCENE_DATA.hpps)  / (1.0 / window.ZOOM)
            }

            $(helper).css('width', `${helperWidth}px`);
            $(helper).css('height', `${helperHeight}px`);

            helper.addClass("draggable-token-creation");
            return helper;

        },
        start: function (event, ui) {
            
            noisy_log("enable_draggable_token_creation start");
            let draggedRow = $(event.target).closest(".list-item-identifier");
            if ($(event.target).hasClass("list-item-identifier")) {
                draggedRow = $(event.target);
            }
            if(!draggedRow.hasClass('selected')){
                $('#tokens-panel .selected').toggleClass('selected', false);
            }
            let draggedItem = find_sidebar_list_item(draggedRow);
            if (!draggedItem.isTypeAoe()) {
                const tokenSize = token_size_for_item(draggedItem);
                const width = Math.round(window.CURRENT_SCENE_DATA.hpps) * tokenSize;
                const helperWidth = width / (1.0 / window.ZOOM);
                $(ui.helper).css({
                    'width': `${helperWidth}px`,
                    'max-width': `${helperWidth}px`,
                    'max-height': `${helperWidth}px`,
                    'min-width': `${helperWidth}px`,
                    'min-height': `${helperWidth}px`
                });
            }
            $(this).draggable('instance').offset.click = {
                left: Math.floor(ui.helper.width() / 2),
                top: Math.floor(ui.helper.height() / 2)
            };
        },
        drag: function (event, ui) {
            if (event.shiftKey) {
                $(ui.helper).css("opacity", 0.5);
            } else {
                $(ui.helper).css("opacity", 1);
            }
        },
        stop: function (event, ui) {
            // $( event.originalEvent.target ).one('click', function(e){ e.stopImmediatePropagation(); } );
            event.stopPropagation(); // prevent the mouseup event from closing the modal
            if ($(ui.helper).hasClass("drag-cancelled")) {
                noisy_log("enable_draggable_token_creation cancelled");
                return;
            }
            const getRowItem = (event) => {
                let draggedRow = $(event.target).closest(".list-item-identifier");
                if ($(event.target).hasClass("list-item-identifier")) {
                    draggedRow = $(event.target);
                }
                let draggedItem = find_sidebar_list_item(draggedRow);
                return draggedItem;
            }
            let droppedOn = document.elementFromPoint(event.clientX, event.clientY);
            noisy_log("droppedOn", droppedOn);
            const numSelected = $('#tokens-panel .selected').length;
            if (droppedOn?.closest("#VTT")) {
                // place a token where this was dropped
                
                if(numSelected == 0){
                    let draggedItem = getRowItem(event);
                    let hidden = event.shiftKey ? true : undefined; // we only want to force hidden if the shift key is help. otherwise let the global and override settings handle it
                    let src = $(ui.helper).attr("data-src");
                    if (ui.helper.attr("data-shape") && ui.helper.attr("data-style")) {
                        src = build_aoe_img_name(ui.helper.attr("data-style"), ui.helper.attr("data-shape"));
                    }
                    create_and_place_token(draggedItem, hidden, src, event.pageX, event.pageY, true, undefined, undefined, undefined);
                }
                else{
                    const listItemArray = [];
                    const selectedItems = $('#tokens-panel .selected');
                    for(let i = 0; i<selectedItems.length; i++){
                        let selectedRow = $(selectedItems[i]);
                        let selectedItem = find_sidebar_list_item(selectedRow);
                        listItemArray.push(selectedItem);
                    }
                    if (listItemArray.length < 10 || confirm(`This will add ${listItemArray.length} tokens which could lead to unexpected results. Are you sure you want to add all of these tokens?`)) {
                        let distanceFromCenter = window.CURRENT_SCENE_DATA.hpps * window.ZOOM * (listItemArray.length / 8);
                        for (let index = 0; index < listItemArray.length; index++) {
                            let item = listItemArray[index];
                            let radius = index / listItemArray.length;
                            let left = event.pageX + (distanceFromCenter * Math.cos(2 * Math.PI * radius));
                            let top = event.pageY + (distanceFromCenter * Math.sin(2 * Math.PI * radius));
                            create_and_place_token(item, event.shiftKey, undefined, left, top, true);
                        }
                    }
                }
               

            } 
            else if(droppedOn?.closest("#encounterWindow")){
                const numSelected = $('#tokens-panel .selected').length;
                const droppedOnWindow = $(droppedOn?.closest("#encounterWindow"));
                const encounterId = droppedOnWindow.attr('data-encounter-id');
                noisy_log("enable_draggable_token_creation stop");
                const customization = find_or_create_token_customization(ItemType.Folder, encounterId);
                if (customization.encounterData == undefined)
                    customization.encounterData = {}
                if (customization.encounterData.tokenItems == undefined)
                    customization.encounterData.tokenItems = {};
                if (numSelected == 0) {
                    const draggedItem = getRowItem(event);

                    if (customization.encounterData.tokenItems[draggedItem.id] != undefined) {
                        customization.encounterData.tokenItems[draggedItem.id].quantity += 1;
                    }
                    else {
                        customization.encounterData.tokenItems[draggedItem.id] = draggedItem;
                        customization.encounterData.tokenItems[draggedItem.id].quantity = 1;
                    }
                    if (draggedItem.type == 'pc') {
                        customization.encounterData.tokenItems[draggedItem.id].isAlly = true;
                    }
                }
                else {
                    const listItemArray = [];
                    const selectedItems = $('#tokens-panel .selected');
                    for (let i = 0; i < selectedItems.length; i++) {
                        const selectedRow = $(selectedItems[i]);
                        const selectedItem = find_sidebar_list_item(selectedRow);
                        listItemArray.push(selectedItem);
                    }
                    for (let index = 0; index < listItemArray.length; index++) {
                        const draggedItem = listItemArray[index];

                        if (customization.encounterData.tokenItems[draggedItem.id] != undefined) {
                            customization.encounterData.tokenItems[draggedItem.id].quantity += 1;
                        }
                        else {
                            customization.encounterData.tokenItems[draggedItem.id] = draggedItem;
                            customization.encounterData.tokenItems[draggedItem.id].quantity = 1;
                        }
                        if (draggedItem.type == 'pc') {
                            customization.encounterData.tokenItems[draggedItem.id].isAlly = true;
                        }
                    }
                }
                persist_token_customization(customization)
                droppedOnWindow.trigger('redrawListing');
            }else {
                noisy_log("Not dropping over element", droppedOn);
            }
        }
    });
}

/** When new PC data comes in, this updates the rows with the data found in window.PLAYER_STATS */
function update_pc_token_rows() {
    window.tokenListItems?.filter(listItem => listItem.isTypePC()).forEach(listItem => {
        let row = find_html_row(listItem, tokensPanel.body);
        if(childWindows['Players']){
            let popoutPC = find_html_row(listItem, $(childWindows['Players'].document).find('body'));
            if(popoutPC != false)
                row = row.add(popoutPC);
        }
        
        if (listItem.sheet in window.TOKEN_OBJECTS) {
            row.addClass("on-scene");
            row.find("button.token-row-add").attr("title", `Locate Token on Scene`);
        } else {
            row.removeClass("on-scene");
            row.find("button.token-row-add").attr("title", `Add Token to Scene`);
        }

        const playerId = getPlayerIDFromSheet(listItem.sheet);
        const pc = find_pc_by_player_id(playerId, false);

        if (pc !== undefined) {
            const color = color_from_pc_object(pc);
            pc.abilities.forEach(a => {
                let abilityValue = row.find(`[data-ability='${a.name}']`);
                abilityValue.find(".ability_modifier").text(a.modifier);
                abilityValue.find(".ability_score").text(a.score);
            });    
            let customizations = find_token_customization(listItem.type, listItem.id);
            
            let rowImage =  customizations?.tokenOptions?.defaultImage != undefined 
                                ? customizations.tokenOptions.defaultImage 
                                : (customizations?.tokenOptions?.alternativeImages?.length > 0) 
                                    ? customizations?.tokenOptions?.alternativeImages[0] 
                                    : pc.image;
            if (rowImage.startsWith('above-bucket-not-a-url')){
                getAvttStorageUrl(avttTokensApplyThumbnailPrefix(rowImage), true).then((url) => {
                    row.find(".token-image").attr('src', url)
                })
            }
            else{
                row.find(".token-image").attr('src', rowImage)
            }
            
            
            
            row.find(".pinv-value").text(pc.passiveInvestigation);
            row.find(".pins-value").text(pc.passiveInsight);
            row.find(".walking-value").text(speed_from_pc_object(pc));
            row.find(".ac-value").text(pc.armorClass);
            row.find(".hp-value").text(pc.hitPointInfo.current || 0);
            row.find(".max-hp-value").text(pc.hitPointInfo.maximum || 0);
            let flyingSpeed = speed_from_pc_object(pc, "Flying");
            row.find(".fly-value").text(flyingSpeed);
            let climbingSpeed = speed_from_pc_object(pc, "Climbing");
            row.find(".climb-value").text(climbingSpeed);
            let swimmingSpeed = speed_from_pc_object(pc, "Swimming");
            row.find(".swim-value").text(swimmingSpeed);
            if(climbingSpeed > 0) {
                row.find(".subtitle-attibute[title='Climb Speed']").show()
            } else {
                row.find(".subtitle-attibute[title='Climb Speed']").hide()
            }
            if(flyingSpeed > 0) {
                row.find(".subtitle-attibute[title='Fly Speed']").show()
            } else{
                row.find(".subtitle-attibute[title='Fly Speed']").hide()
            }
            if(swimmingSpeed > 0) {
                row.find(".subtitle-attibute[title='Swim Speed']").show()
            } else {
                row.find(".subtitle-attibute[title='Swim Speed']").hide()
            }

            row.find(".player-card-footer").css("--player-border-color",  color);
            row.css("--player-border-color",  color);

            row.find(".subtitle-attibute .exhaustion-pip").toggleClass("filled", false);
            if(pc.hitPointInfo.current > 0) {
                row.find(".subtitle-attibute.hp-attribute").show();
                row.find(".hp-attribute.death-saves.ct-health-summary__data").hide();
            } else{
                row.find(".hp-attribute.death-saves.ct-health-summary__data").show();
                row.find(".subtitle-attibute.hp-attribute").hide();
                row.find(`.ct-health-summary__deathsaves-mark`).toggleClass('ct-health-summary__deathsaves-mark--inactive', true);
                row.find(`.ct-health-summary__deathsaves-mark`).toggleClass('ct-health-summary__deathsaves-mark--active', false);
                for(let i = 0; i <= pc.deathSaveInfo.failCount; i++){
                    row.find(`.ct-health-summary__deathsaves--fail .ct-health-summary__deathsaves-mark:nth-of-type(${i})`).toggleClass("ct-health-summary__deathsaves-mark--active", true);
                }
                for(let i = 0; i <= pc.deathSaveInfo.successCount; i++){
                    row.find(`.ct-health-summary__deathsaves--success .ct-health-summary__deathsaves-mark:nth-of-type(${i})`).toggleClass("ct-health-summary__deathsaves-mark--active", true);
                }
            }

            const exhaustionLevel = pc.conditions.find(c => c.name === "Exhaustion")?.level || 0;
            for(let i = 0; i <= exhaustionLevel; i++){
                 row.find(`.subtitle-attibute .exhaustion-pip:nth-of-type(${i})`).toggleClass("filled", true);
            }
            if (pc.inspiration) {
                row.find(".inspiration").show();
            } else {
                row.find(".inspiration").hide();
            }

            row.find('.moreInfo').remove();
            let moreInfo = $(`<div class='moreInfo' style='font-size:12px;'>
                 ${pc.castingInfo.saveDcs.length>0 ? `<div style='margin-top:5px'><strong style='margin-left:5px;'>Spell Save DCs</strong>${pc.castingInfo.saveDcs.map(a => `<div style='margin-left:15px'>${a.sources[0]}: ${a.value}</div>`).join('')}` : ``}
                 ${pc.resistances.length>0 ? `<div style='margin-top:5px'><strong style='margin-left:5px;'>Resistances</strong><div style='margin-left:15px'>${pc.resistances.map(a => `${a.name}`).join(', ')}</div></div>` : ``}
                 ${pc.immunities.length>0 ? `<div style='margin-top:5px'><strong style='margin-left:5px;'>Immunities</strong><div style='margin-left:15px'>${pc.immunities.map(a => `${a.name}`).join(', ')}</div></div>` : ``}
                 ${pc.vulnerabilities.length>0 ? `<div style='margin-top:5px'><strong style='margin-left:5px;'>Vulnerabilities</strong><div style='margin-left:15px'>${pc.vulnerabilities.map(a => `${a.name}`).join(', ')}</div></div>` : ``}
                 ${pc.senses.length>0 ? `<div style='margin-top:5px'><strong style='margin-left:5px;'>Senses</strong><div style='margin-left:15px'>${pc.senses.map(a => `${a.name} ${a.distance}`).join(', ')}</div></div>` : ``}
                 ${pc.proficiencyGroups.length>0 ? `<div style='margin-top:5px'><strong style='margin-left:5px;'>Proficiencies</strong> ${pc.proficiencyGroups.map(a => `<div style='margin-left:15px'><strong>${a.group}:</strong> ${a.values == "" ? `None` : a.values}</div>`).join('')}</div>` : ``}  
               </div>`)
            row.append(moreInfo);

            update_player_online_indicator(playerId, pc.p2pConnected, color);
            row.css("--player-border-color",  color);
        }
    });
}

function random_number_suffix(suffixNumbers = []) {
    let base = suffixNumbers.length + 100
    let randomNumber = Math.floor(Math.random() * base);
    while (suffixNumbers.includes(randomNumber)) {
        randomNumber = Math.floor(Math.random() * base);
        base+=10;
    }
    return randomNumber;
}
/**
 * Processes a pc template statblock and assigns the stats to the token options
 * @param {JQuery<HTMLElement>} container is the conainer that has the statblock in it
 * @param {Object} options is the token options we want to update
 */
function setPcTemplateStats(container, options){
    const match = {
        0: /^str/gi,
        1: /^dex/gi,
        2: /^con/gi,
        3: /^int/gi,
        4: /^wis/gi,
        5: /^cha/gi
    }
    container.find('.abilities-table-container .box-field table tr').map((i, el) => {
        const statName = $(el).find('td.table-row-drag-handle+td, td:nth-of-type(1)').text().trim();
        const statMod = $(el).find('td.table-row-drag-handle+td+td, td:nth-of-type(2)').text().trim().match(/([+-][0-9]+)/gi)?.[0];
        const statSave = $(el).find('td.table-row-drag-handle+td+td+td, td:nth-of-type(3)').text().trim().match(/([+-][0-9]+)/gi)?.[0];
        if (statName) {
            if (!options.customStat) {
                options.customStat = {};
            }
            for (let key in match) {
                if (match[key].test(statName)) {
                    options.customStat[key] = {
                        mod: statMod,
                        save: statSave
                    }
                }
            } 
        }
    }); 

    const armorText = container.find('.combat-metric>.label:contains("Armor Class")+.metric-val').text().trim().match(/([0-9]+)/gi)?.[0];
    if (armorText) {
        options.armorClass = armorText;
    }

    const initiativeText = container.find('.combat-metric>.label:contains("Initiative")+.metric-val').text().trim().match(/([+-][0-9]+)/gi)?.[0];
    if (initiativeText) {
        options.customInit = initiativeText;
    }

    const hpRow = container.find(".hp-row.hp-input .col .box-field");
    if (hpRow.length > 0) {
    const hpIndex = {
        0: 'current',
        1: 'maximum',
        2: 'temp'
    }
    hpRow.map((i, el) => {
        const hpText = $(el).text().trim().match(/([0-9]+)/gi)?.[0];
        if (hpText) {
            options.hitPointInfo = options.hitPointInfo || {};
            options.hitPointInfo[hpIndex[i]] = hpText;
        }
    }); 
    }

    return options;
}
/**Syncs token data back to pc template
 * @param {Token} token is the token we want to sync back to the pc template
 */
function sync_pc_template(token, container) {
  container = container ?? $(`.custom-stat-block[data-token-id='${token.options.id}']`).parent();
  
  const hpRow = container.is('.dnd-sheet') ? container.find(".hp-row.hp-input .col .box-field") : container.find(".dnd-sheet .hp-row.hp-input .col .box-field");
  if (hpRow.length > 0) {
    const hpIndex = {
      0: 'current',
      1: 'maximum',
      2: 'temp'
    }
    hpRow.map((i, el) => {
      $(el).text(token.options.hitPointInfo[hpIndex[i]]);
    }); 
  }
}


/**
 * Creates a {Token} object and places it on the scene.
 * @param listItem {SidebarListItem} the item to create a token from
 * @param hidden {boolean} whether or not the created token should be hidden. Passing undefined will use whatever the global token setting is.
 * @param specificImage {string} the image to use. if undefined, a random image will be used
 * @param eventPageX {number} MouseEvent.pageX if supplied, the token will be placed at this x coordinate, else centered in the view
 * @param eventPageY {number} MouseEvent.pageY if supplied, the token will be placed at this y coordinate, else centered in the view
 * @param disableSnap {boolean} if true, tokens will not snap to the grid. This is false by default and only used when placing multiple tokens
 * @param nameOverride {string} if present will override the list items name with this name. This is for dragging out player aoe tokens from sheets
 */
async function create_and_place_token(listItem, hidden = undefined, specificImage= undefined, eventPageX = undefined, eventPageY = undefined, disableSnap = false, nameOverride = "", mapPoint=false, extraOptions=undefined) {


    if (listItem === undefined) {
        console.warn("create_and_place_token was called without a listItem");
        return;
    }
    
    if (listItem.isTypeFolder() || listItem.isTypeEncounter()) {

        let tokensToPlace = [];

        if (listItem.isTypeFolder()) {
            let fullPath = listItem.fullPath();
            // find and place all items in this folder... but not subfolders
            tokensToPlace = (listItem.fullPath().startsWith(RootFolder.Monsters.path) ? window.monsterListItems : window.tokenListItems)
                .filter(item => !item.isTypeFolder()) // if we ever want to add everything at every subfolder depth, remove this line
                .filter(item => item.folderPath === fullPath);

            if(listItem.encounterData?.tokenItems != undefined){
                for(let i in listItem.encounterData.tokenItems){
                    if(listItem.encounterData.tokenItems[i].type != 'pc'){
                        if(listItem.encounterData.tokenItems[i].quantity != undefined){
                            for(let j = 0; j<listItem.encounterData.tokenItems[i].quantity; j++){
                                tokensToPlace.push(SidebarListItem.fromJson(listItem.encounterData.tokenItems[i])); 
                            }
                        }
                        else{
                            tokensToPlace.push(SidebarListItem.fromJson(listItem.encounterData.tokenItems[i])); 
                        }                    
                    }
                }
            }
        } else if (listItem.isTypeEncounter()) {
            let encounterId = listItem.encounterId;
            let encounterMonsterItems = encounter_monster_items[encounterId];
            if (encounterMonsterItems === undefined || encounterMonsterItems.length === 0) {
                let encounterRow = tokensPanel.body.find(`[data-encounter-id='${encounterId}']`);
                encounterRow.find(".sidebar-list-item-row-item").addClass("button-loading");
                refresh_encounter(encounterRow, listItem, function (response) {
                    encounterRow.find(".sidebar-list-item-row-item").removeClass("button-loading");
                    if (response === true) {
                        create_and_place_token(listItem, hidden, specificImage, eventPageX, eventPageY);
                    }
                })
                return;
            }
            window.EncounterHandler.encounters[encounterId].monsters.forEach(shortMonster => {
                let matchingItem = encounterMonsterItems.find(item => item.monsterData.id === shortMonster.id);
                // we only have one of each monster so make new ones
                tokensToPlace.push(SidebarListItem.Monster(matchingItem.monsterData))
            });
        }

        // What's the threshold we should prompt for?
        if (tokensToPlace.length < 10 || confirm(`This will add ${tokensToPlace.length} tokens which could lead to unexpected results. Are you sure you want to add all of these tokens?`)) {
            // place all tokens fanned out from the center of the view
            let center = center_of_view();
            let mapPoint = convert_point_from_view_to_map(center.x, center.y, false); // do our math on the map coordinate space
            let gridSize = Math.min(window.CURRENT_SCENE_DATA.hpps, window.CURRENT_SCENE_DATA.vpps);
            let distanceFromCenter = gridSize * Math.ceil(tokensToPlace.length / 8); // this creates a pretty decent spacing that grows with the size of the token list
            tokensToPlace.forEach((item, index) => {
                let radius = index / tokensToPlace.length;
                let left = mapPoint.x + (distanceFromCenter * Math.cos(2 * Math.PI * radius));
                let top = mapPoint.y + (distanceFromCenter * Math.sin(2 * Math.PI * radius));
                let viewPoint = convert_point_from_map_to_view(left, top); // convert back to view coordinate space because `create_and_place_token` expects view coordinates to be passed in
                create_and_place_token(item, hidden, undefined, viewPoint.x, viewPoint.y, true);
            });
        }
        return;
    }
    let options = {...window.TOKEN_SETTINGS}
    // set up whatever you need to. We'll override a few things after
    let foundOptions = find_token_options_for_list_item(listItem);
    options = $.extend(true, {}, options, foundOptions); // we may need to put this in specific places within the switch statement below
    const chosenImage = random_image_for_item(listItem, specificImage);
    options.imgsrc = chosenImage;
    options.alternativeImages = includeDDBImages(options.alternativeImages, listItem, options);
            

    if(options.alternativeImagesCustomizations != undefined && options.alternativeImagesCustomizations[options.imgsrc] != undefined){
        const visionOptions = {
            'devilsight': {...options.devilsight},
            'truesight': {...options.truesight},
            'vision': {...options.vision},
            'light1': {...options.light1},
            'light2': {...options.light2}
        }
        options = $.extend(true, 
            {}, 
            options, 
            options.alternativeImagesCustomizations[options.imgsrc], 
            {imgsrc: options.imgsrc}
        ); 
            
        if(options.vision != undefined && options.vision?.feet == undefined && visionOptions?.vision?.feet != undefined){
            options.vision.feet = visionOptions.vision.feet;
        }
        if(options.devilsight != undefined && options.devilsight?.feet == undefined && visionOptions?.devilsight?.feet != undefined){
            options.devilsight.feet = visionOptions.devilsight.feet;
        }
        if(options.truesight != undefined && options.truesight?.feet == undefined && visionOptions?.truesight?.feet != undefined){
            options.truesight.feet = visionOptions.truesight.feet;
        }
         if(options.light1 != undefined && options.light1?.feet == undefined && visionOptions?.light1?.feet != undefined){
            options.light1.feet = visionOptions.light1.feet;
        }
         if(options.light2 != undefined && options.light2?.feet == undefined && visionOptions?.light2?.feet != undefined){
            options.light2.feet = visionOptions.light2.feet;
        }
    }

    options.name = listItem.name;


    let tokenSizeSetting;
    let tokenSize;
    let hpVal;
    let placedCount;
    let color;
    let appendedNumbers = [];
    switch (listItem.type) {
        case ItemType.Folder:
            noisy_log("TODO: place all tokens in folder?", listItem);
            break;
        case ItemType.MyToken:
            tokenSizeSetting = options.tokenSize;
            tokenSize = parseFloat(tokenSizeSetting);
            noisy_log("PLACING SIZE1", options.tokenSize, tokenSize)            
            if (tokenSizeSetting === undefined || typeof tokenSizeSetting !== 'number') {
                tokenSize = 1;
                // TODO: handle custom sizes
            }
            if(tokenSize <= 0.5){
                options.tokenSize = 0.5;
            }
            else{
                options.tokenSize = tokenSize;
            }
            placedCount = 1;
            
            for (let tokenId in window.TOKEN_OBJECTS) {
                if (window.TOKEN_OBJECTS[tokenId].options.itemId === listItem.id) {
                    placedCount++;
                    if(options.placeType == 'random'){
                        const nameNumberMatch = window.TOKEN_OBJECTS[tokenId].options.name.match(/(\d+)$/);
                        if (nameNumberMatch) {
                            appendedNumbers.push(parseInt(nameNumberMatch[1]));
                        }
                    }
                }
            }
            color = TOKEN_COLORS[(placedCount - 1) % 54];
            options.color = `#${color}`;
            switch (options['placeType']) {
                case 'personality':
                    let personailityTrait = getPersonalityTrait()
                    noisy_log(`updating monster name with trait: ${personailityTrait}, and setting color: ${color}`);
                    options.name = ` ${personailityTrait} ${listItem.name}`;
                    break;
                case 'none':
                    break;
                case 'random':
                    const randomNumber = random_number_suffix(appendedNumbers);
                    options.name = `${listItem.name} ${randomNumber}`;
                    break;
                case 'count': 
                default:    
                    if (placedCount > 1) {
                        noisy_log(`updating monster name with count: ${placedCount}, and setting color: ${color}`);
                        options.name = `${listItem.name} ${placedCount}`; 
                    }
                    break;
            }
            
            break;
        case ItemType.PC:
            let pc = window.pcs.find(pc => pc.sheet.includes(listItem.sheet));
            if (pc === undefined) {
                console.warn(`failed to find pc for id ${listItem.sheet}`);
                return;
            }
            options.id = listItem.sheet;
            if(window.all_token_objects[options.id] != undefined){           
                options = $.extend(true, {}, options, window.all_token_objects[options.id].options)
                if (specificImage) { 
                    options = $.extend(true, {}, options, options.alternativeImagesCustomizations?.[specificImage], {imgsrc: chosenImage});
                }       
                else if (options.defaultImage !== undefined) {
                     options = $.extend(true, {}, options, options.alternativeImagesCustomizations?.[specificImage], {imgsrc: chosenImage});
                }
            }
            options.color = color_from_pc_object(pc);
            tokenSizeSetting = options.tokenSize;
            tokenSize = parseFloat(tokenSizeSetting);
            if (tokenSizeSetting === undefined || typeof tokenSizeSetting !== 'number') {
                tokenSize = 1;
                // TODO: handle custom sizes
            }
            if (tokenSize <= 0.5) {
                options.tokenSize = 0.5;
            } else {
                options.tokenSize = tokenSize;
            }
            if(pc){
                options.hitPointInfo = pc.hitPointInfo;
                options.armorClass = pc.armorClass;
            }
            options.name = listItem.name;
            break;
        case ItemType.Monster:
            switch (options['defaultmaxhptype']) {
                case 'max':
                    const hitDiceData = listItem.monsterData.hitPointDice;
                    hpVal = hitDiceData.diceCount * hitDiceData.diceValue + hitDiceData.fixedValue;
                    break;
                case 'roll':
                    hpVal = new rpgDiceRoller.DiceRoll(listItem.monsterData.hitPointDice.diceString).total;
                    break;
                case 'adv':
                    hpVal = new rpgDiceRoller.DiceRoll(`{${listItem.monsterData.hitPointDice.diceString}, ${listItem.monsterData.hitPointDice.diceString}}kh1`).total;
                    break;
                case 'dis':
                    hpVal = new rpgDiceRoller.DiceRoll(`{${listItem.monsterData.hitPointDice.diceString}, ${listItem.monsterData.hitPointDice.diceString}}kl1`).total;
                    break;
                case 'average':
                default:
                    hpVal = listItem.monsterData.averageHitPoints;
                    break;
            }
            options.hitPointInfo = {
                current: hpVal,
                maximum: hpVal,
                temp: 0
            };
            tokenSizeSetting = options.tokenSize;
            tokenSize = parseFloat(tokenSizeSetting);
            if (tokenSizeSetting === undefined || typeof tokenSizeSetting !== 'number') {
                options.sizeId = listItem.monsterData.sizeId;
                // TODO: handle custom sizes
            }
            options.armorClass = listItem.monsterData.armorClass;
            options.monster = listItem.monsterData.id;
            options.stat = listItem.monsterData.id;

            placedCount = 1;
            appendedNumbers = [];
            for (let tokenId in window.TOKEN_OBJECTS) {
                if (window.TOKEN_OBJECTS[tokenId].options.monster === listItem.monsterData.id || window.TOKEN_OBJECTS[tokenId].options.stat === listItem.monsterData.id) {
                    placedCount++;
                    if(options.placeType == 'random'){
                        const nameNumberMatch = window.TOKEN_OBJECTS[tokenId].options.name.match(/(\d+)$/);
                        if (nameNumberMatch) {
                            appendedNumbers.push(parseInt(nameNumberMatch[1]));
                        }
                    }
                }
            }
            color = TOKEN_COLORS[(placedCount - 1) % 54];
            options.color = `#${color}`;
            switch (options['placeType']) {
                case 'personality':
                    let personailityTrait = getPersonalityTrait()
                    noisy_log(`updating monster name with trait: ${personailityTrait}, and setting color: ${color}`);
                    options.name = ` ${personailityTrait} ${listItem.name}`;
                    break;
                case 'none':
                    break;
                case 'random':
                    const randomNumber = random_number_suffix(appendedNumbers);
                    options.name = `${listItem.name} ${randomNumber}`;
                    break;
                case 'count': 
                default:    
                    if (placedCount > 1) {
                        noisy_log(`updating monster name with count: ${placedCount}, and setting color: ${color}`);
                        options.name = `${listItem.name} ${placedCount}`; 
                    }
                    break;
            }
            if(listItem.monsterData.senses.length > 0){
               
                const vision = get_monster_senses(listItem.monsterData.senses);
                if(foundOptions.vision == undefined){
                    options.vision = {
                        feet: vision.darkvision.toString(),
                        color: (window.TOKEN_SETTINGS?.vision?.color) ? window.TOKEN_SETTINGS.vision.color : 'rgba(142, 142, 142, 1)'
                    }
                }
                if(foundOptions.truesight == undefined){
                    options.truesight = {
                        feet: vision.truesight.toString(),
                        color: (window.TOKEN_SETTINGS?.truesight?.color) ? window.TOKEN_SETTINGS.truesight.color : 'rgba(142, 142, 142, 1)'
                    }
                }
                if(foundOptions.devilsight == undefined){
                    options.devilsight = {
                        feet: vision.devilsight.toString(),
                        color: (window.TOKEN_SETTINGS?.devilsight?.color) ? window.TOKEN_SETTINGS.devilsight.color : 'rgba(142, 142, 142, 1)'
                    }
                }
            }
            break;
        case ItemType.Open5e:
             switch (options['defaultmaxhptype']) {
                case 'max':
                    const hitDiceData = listItem.monsterData.hitPointDice;
                    hpVal = hitDiceData.diceCount * hitDiceData.diceValue + hitDiceData.fixedValue;
                    break;
                case 'roll':
                    hpVal = new rpgDiceRoller.DiceRoll(listItem.monsterData.hitPointDice.diceString).total;
                    break;
                case 'adv':
                    hpVal = new rpgDiceRoller.DiceRoll(`{${listItem.monsterData.hitPointDice.diceString}, ${listItem.monsterData.hitPointDice.diceString}}kh1`).total;
                    break;
                case 'dis':
                    hpVal = new rpgDiceRoller.DiceRoll(`{${listItem.monsterData.hitPointDice.diceString}, ${listItem.monsterData.hitPointDice.diceString}}kl1`).total;
                    break;
                case 'average':
                default:
                    hpVal = listItem.monsterData.averageHitPoints;
                    break;
            }
            options.hitPointInfo = {
                current: hpVal,
                maximum: hpVal,
                temp: 0
            };
            tokenSizeSetting = options.tokenSize;
            tokenSize = parseFloat(tokenSizeSetting);
            if (tokenSizeSetting === undefined || typeof tokenSizeSetting !== 'number') {
                options.sizeId = listItem.monsterData.sizeId;
                // TODO: handle custom sizes
            }
            options.armorClass = listItem.monsterData.armorClass;
            options.monster = "open5e";
            options.stat = listItem.monsterData.key;
            placedCount = 1;
            appendedNumbers = [];
            for (let tokenId in window.TOKEN_OBJECTS) {
                if (window.TOKEN_OBJECTS[tokenId].options.monster === listItem.monsterData.key || window.TOKEN_OBJECTS[tokenId].options.stat === listItem.monsterData.key) {
                    placedCount++;
                    if(options.placeType == 'random'){
                        const nameNumberMatch = window.TOKEN_OBJECTS[tokenId].options.name.match(/(\d+)$/);
                        if (nameNumberMatch) {
                            appendedNumbers.push(parseInt(nameNumberMatch[1]));
                        }
                    }
                }
            }
            color = TOKEN_COLORS[(placedCount - 1) % 54];
            options.color = `#${color}`;
            switch (options['placeType']) {
           
                case 'personality':
                    let personailityTrait = getPersonalityTrait()
                    noisy_log(`updating monster name with trait: ${personailityTrait}, and setting color: ${color}`);
                    options.name = ` ${personailityTrait} ${listItem.name}`;
                    break;
                case 'none':
                    break;
                case 'random':
                    const randomNumber = random_number_suffix(appendedNumbers);
                    options.name = `${listItem.name} ${randomNumber}`;
                    break;
                case 'count': 
                default:    
                    if (placedCount > 1) {
                        noisy_log(`updating monster name with count: ${placedCount}, and setting color: ${color}`);
                        options.name = `${listItem.name} ${placedCount}`; 
                    }
                    break;
            }
            break;
        case ItemType.BuiltinToken:
            tokenSizeSetting = options.tokenSize;
            tokenSize = parseFloat(tokenSizeSetting);
            if (tokenSizeSetting === undefined || typeof tokenSizeSetting !== 'number') {
                tokenSize = 1;
                // TODO: handle custom sizes
            }
            if(tokenSize <= 0.5){
                options.tokenSize = 0.5;
            }
            else{
                options.tokenSize = tokenSize;
            }
            placedCount = 1;
            appendedNumbers = [];
            for (let tokenId in window.TOKEN_OBJECTS) {
                if (window.TOKEN_OBJECTS[tokenId].options.itemId === listItem.id) {
                    placedCount++;          
                    if(options.placeType == 'random'){
                        const nameNumberMatch = window.TOKEN_OBJECTS[tokenId].options.name.match(/(\d+)$/);
                        if (nameNumberMatch) {
                            appendedNumbers.push(parseInt(nameNumberMatch[1]));
                        }
                    }
                }
            }
            color = TOKEN_COLORS[(placedCount - 1) % 54];
            options.color = `#${color}`;
            switch (options['placeType']) {
                case 'personality':
                    let personailityTrait = getPersonalityTrait()
                    noisy_log(`updating monster name with trait: ${personailityTrait}, and setting color: ${color}`);
                    options.name = ` ${personailityTrait} ${listItem.name}`;
                    break;
                case 'none':
                    break;
                case 'random':
                    const randomNumber = random_number_suffix(appendedNumbers);
                    options.name = `${listItem.name} ${randomNumber}`;
                    break;
                case 'count': 
                default:    
                    if (placedCount > 1) {
                        noisy_log(`updating monster name with count: ${placedCount}, and setting color: ${color}`);
                        options.name = `${listItem.name} ${placedCount}`; 
                    }
                    break;
            }
            
            break;
        case ItemType.Aoe:
            // we don't want to allow other options for aoe so this is a full replacement of options
            options = build_aoe_token_options(listItem.style, listItem.shape, listItem.size, nameOverride);
            // specificImage = options.imgsrc; // force it to use what we just built
            break;
    }
    if(options.statBlock && window.JOURNAL.notes[options.statBlock] != undefined){
        let statText = $(`<div>${window.JOURNAL.notes[options.statBlock].text}</div>`);
        statText.find('style').remove();
        statText=statText[0].innerHTML;
        let hitDiceData =  $(statText).find('.custom-hp-roll.custom-stat').text();
        let averageHP = $(statText).find('.custom-avghp.custom-stat').text();
        let searchText = statText.replaceAll('mon-stat-block-2024', '').replaceAll(/\&nbsp\;/g,' ')
        if(averageHP == ''){
            let match = searchText.matchAll(/(Hit Points|hp)[\s\S]*?[\s>]([0-9]+)/gi).next()
            if(match.value != undefined){
                averageHP = match.value[2] 
            }
        }
        if(hitDiceData == ''){
            const hpRollRegex = /(Hit Points|hp)[\s\S]+?\((([0-9]+d[0-9]+)\s?([+-]\s?[0-9]+)?)\)|Hit Points[\s\S]+?\(([0-9]+\s?([+-]\s?([0-9]+d[0-9]+))?)\)/gi
            let match = searchText.matchAll(hpRollRegex).next()
            if(match.value != undefined){
                if(match.value[2] != undefined)
                    hitDiceData = match.value[2] 
                else if(match.value[5] != undefined)
                    hitDiceData = match.value[5] 
            }
        }
         switch (options['defaultmaxhptype']) {
            case 'max':
                if(hitDiceData != ''){
                    hpVal = new rpgDiceRoller.DiceRoll(hitDiceData).maxTotal;
                }else if(averageHP && averageHP != ''){
                    hpVal = averageHP;          
                }
                break;
            case 'roll':
                if(hitDiceData && hitDiceData != ''){
                    hpVal = new rpgDiceRoller.DiceRoll(hitDiceData).total;
                }else if(averageHP && averageHP != ''){
                    hpVal = averageHP;          
                }
                break;
            case 'adv':
                if(hitDiceData && hitDiceData != ''){
                    hpVal = new rpgDiceRoller.DiceRoll(`{${hitDiceData}, ${hitDiceData}}kh1`).total;
                }else if(averageHP && averageHP != ''){l
                    hpVal = averageHP;          
                }
                break;
            case 'dis':
                if(hitDiceData && hitDiceData != ''){
                    hpVal = new rpgDiceRoller.DiceRoll(`{${hitDiceData}, ${hitDiceData}}kl1`).total;
                }else if(averageHP && averageHP != ''){
                    hpVal = averageHP;          
                }
                break;
            case 'average':
            default:
                if(averageHP && averageHP != ''){
                    hpVal = averageHP;          
                }
                break;
        }
        if(hpVal){
            options.hitPointInfo = {
                current: hpVal,
                maximum: hpVal,
                temp: 0
            };
        }
        let newStatBlockInit = searchText.matchAll(/Initiative[\s\S]*?([\s>]([+-][0-9]+)|[\s>(](\d+)\)?)/gi).next()

        if(newStatBlockInit.value != undefined){
            options.customInit = newStatBlockInit.value[2];
            options.customInitStatic = newStatBlockInit.value[3]; 
        }        

        const newInit = $(searchText).find('.custom-initiative.custom-stat').text();
        if(newInit){
            const match = newInit.matchAll(/([+-][0-9]+)|(\d+)/gi).next()
            if(match.value != undefined){
                options.customInit = match.value[1];
                options.customInitStatic = match.value[2]; 
            }
        }

        let newAC = $(searchText).find('.custom-ac.custom-stat').text();

        if(newAC == ''){
            let match = searchText.matchAll(/(Armor Class|ac)[\s\S]*?[\s>]([0-9]+)[<\.\s]/gi).next()
            if(match.value != undefined && match.value[2] != undefined){
                newAC = match.value[2]
            }
        }

        options.armorClass = (newAC) ? newAC : options.armorClass;

        let pcURL = $(searchText).find('.custom-pc-sheet.custom-stat').text();
        if (pcURL) { 
            try{
                const charURLparts = pcURL.match(/.*?\/characters\/([0-9]+)(\/.*?)?/i);
                const charDetails  = await DDBApi.fetchCharacterDetails([charURLparts[1]]);
                removeUnusedPlayerData(charDetails[0]);
                options.color = color_from_pc_object(charDetails[0]);
                options = $.extend(true, {}, charDetails[0], options);
                options.customStat = options.abilities;
                if(!options.customInit){
                    options.customInit = options.initiativeBonus;
                }
                delete options.abilities;
            }
            catch{
                showErrorMessage(`Failed to fetch character data from DDB for url: ${pcURL}; It's possible the url is incorrect or you do not have access to the character`);
            }
        }

        options = setPcTemplateStats($(`<div>${searchText}</div>`), options);

        if (options.customStat == undefined &&$(searchText).find('table.abilities-saves, table.stat-table').length > 0) {
            let physicalStats = $(searchText).find('table.abilities-saves.physical, table.stat-table.physical');
            let mentalStats = $(searchText).find('table.abilities-saves.mental, table.stat-table.mental');
            options.customStat = {
                '0': {
                    mod: physicalStats.find('tr:nth-of-type(1) td:nth-of-type(2)').text(),
                    save: physicalStats.find('tr:nth-of-type(1) td:nth-of-type(3)').text()
                },
                '1': {
                    mod: physicalStats.find('tr:nth-of-type(2) td:nth-of-type(2)').text(),
                    save: physicalStats.find('tr:nth-of-type(2) td:nth-of-type(3)').text()
                },
                '2': {
                    mod: physicalStats.find('tr:nth-of-type(3) td:nth-of-type(2)').text(),
                    save: physicalStats.find('tr:nth-of-type(3) td:nth-of-type(3)').text()
                },
                '3': {
                    mod: mentalStats.find('tr:nth-of-type(1) td:nth-of-type(2)').text(),
                    save: mentalStats.find('tr:nth-of-type(1) td:nth-of-type(3)').text(),
                },
                '4': {
                    mod: mentalStats.find('tr:nth-of-type(2) td:nth-of-type(2)').text(),
                    save: mentalStats.find('tr:nth-of-type(2) td:nth-of-type(3)').text()
                },
                '5': {
                    mod: mentalStats.find('tr:nth-of-type(3) td:nth-of-type(2)').text(),
                    save: mentalStats.find('tr:nth-of-type(3) td:nth-of-type(3)').text()
                }
            }
        }

        if (options.customStat == undefined) {
            let match = searchText.matchAll(/STR[<\s][\s\S]+?\(([+-][0-9]+)\)[\s\S]+?\(([+-][0-9]+)\)[\s\S]+?\(([+-][0-9]+)\)[\s\S]+?\(([+-][0-9]+)\)[\s\S]+?\(([+-][0-9]+)\)[\s\S]+?\(([+-][0-9]+)\)/gi).next()
            if (match.value != undefined) {
                const str = match.value[1] != undefined ? match.value[1] : '+0'
                const dex = match.value[2] != undefined ? match.value[2] : '+0'
                const con = match.value[3] != undefined ? match.value[3] : '+0'
                const int = match.value[4] != undefined ? match.value[4] : '+0'
                const wis = match.value[5] != undefined ? match.value[5] : '+0'
                const cha = match.value[6] != undefined ? match.value[6] : '+0'

                options.customStat = {
                    '0': {
                        mod: str
                    },
                    '1': {
                        mod: dex
                    },
                    '2': {
                        mod: con
                    },
                    '3': {
                        mod: int
                    },
                    '4': {
                        mod: wis
                    },
                    '5': {
                        mod: cha
                    }
                }
            }

            let matchStrSave = searchText.matchAll(/Saving Throw[\s\S]+?str[\s]?([+-][0-9]+)?/gi).next()
            let matchDexSave = searchText.matchAll(/Saving Throw[\s\S]+?dex[\s]?([+-][0-9]+)?/gi).next()
            let matchConSave = searchText.matchAll(/Saving Throw[\s\S]+?con[\s]?([+-][0-9]+)?/gi).next()
            let matchIntSave = searchText.matchAll(/Saving Throw[\s\S]+?int[\s]?([+-][0-9]+)?/gi).next()
            let matchWisSave = searchText.matchAll(/Saving Throw[\s\S]+?wis[\s]?([+-][0-9]+)?/gi).next()
            let matchChaSave = searchText.matchAll(/Saving Throw[\s\S]+?cha[\s]?([+-][0-9]+)?/gi).next()


            if (options.customStat == undefined) {
                options.customStat = {
                    '0': {
                        mod: '+0'
                    },
                    '1': {
                        mod: '+0'
                    },
                    '2': {
                        mod: '+0'
                    },
                    '3': {
                        mod: '+0'
                    },
                    '4': {
                        mod: '+0'
                    },
                    '5': {
                        mod: '+0'
                    }
                }
            }
            options.customStat[0]['save'] = (matchStrSave.value && matchStrSave.value[1] != undefined) ? matchStrSave.value[1] : options.customStat[0]['mod'];
            options.customStat[1]['save'] = (matchDexSave.value && matchDexSave.value[1] != undefined) ? matchDexSave.value[1] : options.customStat[1]['mod'];
            options.customStat[2]['save'] = (matchConSave.value && matchConSave.value[1] != undefined) ? matchConSave.value[1] : options.customStat[2]['mod'];
            options.customStat[3]['save'] = (matchIntSave.value && matchIntSave.value[1] != undefined) ? matchIntSave.value[1] : options.customStat[3]['mod'];
            options.customStat[4]['save'] = (matchWisSave.value && matchWisSave.value[1] != undefined) ? matchWisSave.value[1] : options.customStat[4]['mod'];
            options.customStat[5]['save'] = (matchChaSave.value && matchChaSave.value[1] != undefined) ? matchChaSave.value[1] : options.customStat[5]['mod'];
        }
        options.monster = 'customStat'
    }
    
    options.color = foundOptions.color ?? options.color;
    



    

    options.itemType = listItem.type;
    options.itemId = listItem.id;
    options.listItemPath = listItem.fullPath();
    if (hidden === true || hidden === false) {
        options.hidden = hidden;
    }
    



    if(extraOptions != undefined){
        options = $.extend(true, {}, options, extraOptions);
    }


    delete options.undefined;
    delete options[""];
    noisy_log("create_and_place_token about to place token with options", options, hidden, mapPoint, eventPageX, eventPageY, disableSnap);

    if (eventPageX === undefined || eventPageY === undefined) {
        place_token_in_center_of_view(options);
    } else if(mapPoint==false){
        let mapPosition = convert_point_from_view_to_map(eventPageX, eventPageY, disableSnap);
        place_token_at_map_point(options, mapPosition.x, mapPosition.y);
    }
    else{
        place_token_at_map_point(options, eventPageX, eventPageY);
    }
}

const token_size_for_item = function () {
    // round to nearest hundreth with default (ADJUST SIZE ROUNDING HERE)
    function roundTokenSize(s, defaultSize = 1) {
        return isNaN(s) ? defaultSize : Math.max(0.5, +s.toFixed(2));
    }
    function tokenSizeDefault(type, sizeId) {
        switch(type) {
        case ItemType.Monster:
        case ItemType.Open5e:
            switch (sizeId) {
            case 5: return 2;
            case 6: return 3;
            case 7: return 4;
            default: return 1;
            }
        default: return 1;
        }
    }
    /**
     * determines the size of the token the given item represents
     * @param listItem {SidebarListItem} the item representing a token
     * @returns {number} the tokenSize that corresponds to the token you're looking for
     */
    return function(listItem, selectedTokenImage) {
        switch (listItem.type) {
        case ItemType.Folder:
            return 1;
        case ItemType.Aoe:
            return listItem.size;
        default:
            const options = find_token_options_for_list_item(listItem);
            const tokenSize = parseFloat(options.alternativeImagesCustomizations?.[selectedTokenImage]?.tokenSize ?? options.tokenSize ?? 1);
            return roundTokenSize(parseFloat(tokenSize),
                tokenSizeDefault(listItem.type, listItem?.monsterData?.sizeId));
        }
    }
}();

/**
 * finds and returns alternative images for the given listItem.
 * @param listItem {SidebarListItem} the item you need a random image for
 * @returns {string[]} a list of url strings
 */
function alternative_images_for_item(listItem) {
    if (!listItem) return [];
    let alternativeImages;
    let customization;
    switch (listItem.type) {
        case ItemType.MyToken:
        case ItemType.PC:
        case ItemType.Monster:
        case ItemType.Open5e:
            customization = find_token_customization(listItem.type, listItem.id);
            if (customization) {
                alternativeImages = customization.alternativeImages();
            }
            break;
        case ItemType.BuiltinToken:
            customization = find_token_customization(listItem.type, listItem.id);
            alternativeImages = listItem.tokenOptions.alternativeImages;
            break
        case ItemType.DDBToken:
            customization = find_token_customization(listItem.type, listItem.id);
            alternativeImages = listItem.tokenOptions.alternativeImages;
            break;
    }
    alternativeImages = includeDDBImages(alternativeImages, listItem, find_token_options_for_list_item(listItem));
    if (alternativeImages === undefined) {
        alternativeImages = [];
    }

    return alternativeImages;
}

/**
 * finds a random image for the given item
 * @param listItem {SidebarListItem} the item you need a random image for
 * @param specificImage {string|undefined} the url of an image to use if it properly parses; if undefined or unparsable, a random image will be returned instead
 * @returns {string} the url an image associated with the provided listItem
 */
function random_image_for_item(listItem, specificImage) {
    const validSpecifiedImage = parse_img(specificImage);
    if (validSpecifiedImage !== undefined && validSpecifiedImage.length > 0) {
        noisy_log("random_image_for_item validSpecifiedImage", validSpecifiedImage);
        return validSpecifiedImage
    }
    const customizations = find_token_customization(listItem.type, listItem.id);
    const validDefaultImage = parse_img(customizations?.tokenOptions?.defaultImage);
    if (validDefaultImage !== undefined && validDefaultImage.length > 0) {
        noisy_log("random_image_for_item validDefaultImage", validDefaultImage);
        return validDefaultImage
    }
    const alternativeImages = alternative_images_for_item(listItem);
    if (alternativeImages !== undefined && alternativeImages.length > 0) {
        const randomIndex = getRandomInt(0, alternativeImages.length);
        noisy_log("random_image_for_item", alternativeImages, randomIndex);
        return parse_img(alternativeImages[randomIndex]);
    } else {
        noisy_log("random_image_for_item alternativeImages empty, returning", listItem.image);
        return parse_img(listItem.image);
    }
}

/**
 * queues an API request to DDB that searches for monsters
 * @param searchTerm {string} the search term used to search for monsters
 * @param skip {number} the pagination offset. (This is used with the "load more" button)
 * @param callback {function} a function that takes the JSON object returned by the DDB API
 */
function search_monsters(searchTerm, skip, callback) {
   noisy_log("search_monsters starting");
    if (typeof callback !== 'function') {
        callback = function(){};
    }
    let offset = 0;
    let skipInt = parseInt(skip);
    if (!isNaN(skipInt)) {
        offset = skipInt;
    }
    let searchParam = "";
    if (searchTerm !== undefined && searchTerm.length > 0) {
        searchParam += `&search=${encodeURIComponent(searchTerm)}`;
    }
    let filterParams = monster_search_filter_query_param();
    if (filterParams.length > 0) {
        searchParam += `&${filterParams}`;
    }
    noisy_log(`search_monsters calling API https://monster-service.dndbeyond.com/v1/Monster?skip=${offset}&take=100${searchParam}`);
    window.ajaxQueue.addDDBRequest({
        url: `https://monster-service.dndbeyond.com/v1/Monster?skip=${offset}&take=100${searchParam}`,
        success: function (responseData) {
            noisy_log(`search_monsters succeeded`);
            callback(responseData);
        },
        failure: function (errorMessage) {
            console.warn(`search_monsters failed`, errorMessage);
            callback(false);
        }
    });
}

/** sets up the contextMenu for token rows in the sidebar */
function register_token_row_context_menu() {

    // don't allow the context menu when right clicking on the add button since that adds a hidden token
    tokensPanel.body.find(".sidebar-list-item-row").on("contextmenu", ".token-row-add", function(event) {
        event.preventDefault();
        event.stopPropagation();
        let clickedRow = $(event.target).closest(".list-item-identifier");
        let clickedItem = find_sidebar_list_item(clickedRow);
        create_and_place_token(clickedItem, true);
    });

    $.contextMenu({
        selector: "#tokens-panel .sidebar-list-item-row",
        build: function(element, e) {

            let menuItems = {};

            let rowHtml = $(element);
            let rowItem = find_sidebar_list_item(rowHtml);
            if (rowItem === undefined) {
                console.warn("register_token_row_context_menu failed to find row item", element, e)
                menuItems["unexpected-error"] = {
                    name: "An unexpected error occurred",
                    disabled: true
                };
                return { items: menuItems };
            }
            const selectedClicked = rowHtml.closest('.sidebar-list-item-row').hasClass('selected')
            if (!selectedClicked) {
                $('#tokens-panel .selected').removeClass('selected');
            }
            menuItems["place"] = {
                name: (rowItem.isTypeFolder() || rowItem.isTypeEncounter()) ? "Place Tokens" : "Place Token",
                callback: function(itemKey, opt, originalEvent) {
                    const listItemArray = [];
                    const selectedItems = $('#tokens-panel .selected');

                    if (!selectedItems.length){
                        let itemToPlace = find_sidebar_list_item(opt.$trigger);
                        create_and_place_token(itemToPlace);
                    }else{
                        const listItemArray = [];
                        for (let i = 0; i < selectedItems.length; i++) {
                            let selectedRow = $(selectedItems[i]);
                            let selectedItem = find_sidebar_list_item(selectedRow);
                            listItemArray.push(selectedItem);
                        }
                        if (listItemArray.length < 10 || confirm(`This will add ${listItemArray.length} tokens which could lead to unexpected results. Are you sure you want to add all of these tokens?`)) {
                            let distanceFromCenter = window.CURRENT_SCENE_DATA.hpps * window.ZOOM * (listItemArray.length / 8);
                            for (let index = 0; index < listItemArray.length; index++) {
                                let item = listItemArray[index];
                                let radius = index / listItemArray.length;
                                const centerView = center_of_view();
                                let left = centerView.x + (distanceFromCenter * Math.cos(2 * Math.PI * radius));
                                let top = centerView.y + (distanceFromCenter * Math.sin(2 * Math.PI * radius));
                                create_and_place_token(item, true, undefined, left, top, true);
                            }
                        }
                    }
                   
                    
                }
            };

            menuItems["placeHidden"] = {
                name: (rowItem.isTypeFolder() || rowItem.isTypeEncounter()) ? "Place Hidden Tokens" : "Place Hidden Token",
                callback: function (itemKey, opt, originalEvent) {
                    const listItemArray = [];
                    const selectedItems = $('#tokens-panel .selected');
         
                    if (!selectedItems.length) {
                        let itemToPlace = find_sidebar_list_item(opt.$trigger);
                        create_and_place_token(itemToPlace, true);
                    } else {
                        const listItemArray = [];
                        for (let i = 0; i < selectedItems.length; i++) {
                            let selectedRow = $(selectedItems[i]);
                            let selectedItem = find_sidebar_list_item(selectedRow);
                            listItemArray.push(selectedItem);
                        }
                        if (listItemArray.length < 10 || confirm(`This will add ${listItemArray.length} tokens which could lead to unexpected results. Are you sure you want to add all of these tokens?`)) {
                            let distanceFromCenter = window.CURRENT_SCENE_DATA.hpps * window.ZOOM * (listItemArray.length / 8);
                            for (let index = 0; index < listItemArray.length; index++) {
                                let item = listItemArray[index];
                                let radius = index / listItemArray.length;
                                const centerView = center_of_view();
                                let left = centerView.x + (distanceFromCenter * Math.cos(2 * Math.PI * radius));
                                let top = centerView.y + (distanceFromCenter * Math.sin(2 * Math.PI * radius));
                                create_and_place_token(item, true, undefined, left, top, true);
                            }
                        }
                    }


                }
            };


            if (!selectedClicked && !rowItem.isTypeFolder() && !rowItem.isTypeEncounter()) {
                // copy url doesn't make sense for folders
                menuItems["copyUrl"] = {
                    name: "Copy Url",
                    callback: function(itemKey, opt, originalEvent) {
                        let itemToCopy = find_sidebar_list_item(opt.$trigger);
                        copy_to_clipboard(itemToCopy.image);
                    }
                };
                menuItems["sendToGamelog"] = {
                    name: "Send to Gamelog",
                    callback: function(itemKey, opt, originalEvent) {
                        let imgHtml = $(rowHtml).find('.sidebar-list-item-row-img').clone();
                        imgHtml.find('img, video').addClass('magnify');
                        imgHtml.find('img, video').attr('href', imgHtml.find('img, video').attr('src'));
                        imgHtml = imgHtml.html();
                        imgHtml = imgHtml.replace('video-listing', '');
                        imgHtml = imgHtml.replace('disableremoteplayback', 'disableremoteplayback autoplay loop');

                        let msgdata = {
                            player: window.PLAYER_NAME,
                            img: window.PLAYER_IMG, 
                            text: imgHtml,
                        };
                        window.MB.inject_chat(msgdata)
                    }
                };
            }
            if (rowItem.isTypePC()){
                menuItems["pullToScene"] = {
                    name: "Pull to Current Scene",
                    callback: async function(itemKey, opt, originalEvent){       
                        const pcItem = await find_sidebar_list_item(opt.$trigger);  
                        const selectedItems = $('#tokens-panel .selected');
                        
                        
                        const currentScene = await AboveApi.getCurrentScene();   
                        const sceneIds = (currentScene.playerscene && currentScene.playerscene.players) ?
                            { ...currentScene.playerscene } :
                            { players: currentScene.playerscene };
                        

                        
                        if (!selectedItems.length) {
                            let playerId = pcItem.id.split('/')[4];
                            sceneIds[playerId] = window.CURRENT_SCENE_DATA.id
                        } else {
                            const listItemArray = [];
                            for (let i = 0; i < selectedItems.length; i++) {
                                let selectedRow = $(selectedItems[i]);
                                let selectedItem = await find_sidebar_list_item(selectedRow);
                                if (selectedItem.isTypePC())
                                    listItemArray.push(selectedItem);

                            }
                            for (let index = 0; index < listItemArray.length; index++) {
                                let pcItem = listItemArray[index];
                                let playerId = pcItem.id.split('/')[4];
                                sceneIds[playerId] = window.CURRENT_SCENE_DATA.id
                            }      
                        } 

                        window.splitPlayerScenes = sceneIds;
                        window.MB.sendMessage("custom/myVTT/switch_scene", { sceneId: sceneIds });
                        did_update_scenes();    
                    }
                }
            }
            if (!selectedClicked && rowItem.canEdit() ) {
                menuItems["edit"] = {
                    name: "Edit",
                    callback: function(itemKey, opt, originalEvent) {
                        let itemToEdit = find_sidebar_list_item(opt.$trigger);
                        display_sidebar_list_item_configuration_modal(itemToEdit);
                    }
                };
            }

            if (!selectedClicked && rowItem.isTypeEncounter()) {
                menuItems["refresh"] = {
                    name: "Refresh",
                    callback: function(itemKey, opt, originalEvent) {
                        refresh_encounter(rowHtml, rowItem);
                    }
                };
            }
            if ((find_token_customization(rowItem.type, rowItem.id) != undefined || rowItem.isTypeFolder()) && !rowItem.isTypeEncounter() && rowItem.folderType != 'encounter'){
                menuItems['export'] = {
                    name: rowItem.isTypeFolder() ? "Export Folder" : "Export Token",
                    callback: function (itemKey, opt, e) {

                        let customization_export = function (tokenCustomizations) {
                            build_import_loading_indicator('Preparing Export File');
                            let DataFile = {
                                version: 2,
                                scenes: [{}],
                                tokencustomizations: [],
                                notes: {},
                                journalchapters: [],
                                soundpads: {}
                            };
                            let currentdate = new Date();
                            let datetime = `${currentdate.getFullYear()}-${(currentdate.getMonth() + 1)}-${currentdate.getDate()}`

                            DataFile.tokencustomizations = tokenCustomizations; 
                            
                            const notes = Object.fromEntries(
                                tokenCustomizations.filter(d => window.JOURNAL.notes[d.id]?.statBlock == true).map(d => {
                                    return [d.id, window.JOURNAL.notes[d.id]];
                                })
                            );

                            DataFile.notes = notes;
                            download(b64EncodeUnicode(JSON.stringify(DataFile, null, "\t")), `${window.CAMPAIGN_INFO.name}-${datetime}-token.abovevtt`, "text/plain");

                            $(".import-loading-indicator").remove();
                        }
                        let exportTokenFolder = function (exportItems, toExport) {
                            for (let i = 0; i < exportItems.length; i++) {
                                if (exportItems[i].tokenType == 'folder') {
                                    let subExportItems = window.TOKEN_CUSTOMIZATIONS.filter(d => d.parentId == exportItems[i].id)
                                    exportTokenFolder(subExportItems, toExport);
                                }
                                toExport.push(exportItems[i]);
                            }
                        };

                        let findAncestor = function (exportItem, found = []) {
                            if (exportItem == undefined) {
                                return found;
                            }
                            let parent = window.TOKEN_CUSTOMIZATIONS.find(d => exportItem.parentId == d.id);
                            if (parent) {
                                found.push(parent);
                                return findAncestor(parent, found);
                            } else {
                                return found;
                            }
                        };
                        const selectedItems = $('#tokens-panel .selected');

                        if (!selectedItems.length) {
                            if (rowItem.isTypeFolder()) {
                                let toExport = [];
                                let exportItems = window.TOKEN_CUSTOMIZATIONS.filter(d => (d.parentId == rowItem.id && d.rootId == "myTokensFolder") || (d.tokenType == rowItem.folderType && rowItem.parentId == "_" && d.rootId != "myTokensFolder"));
                                exportTokenFolder(exportItems, toExport);

                                let selectedExportItem = window.TOKEN_CUSTOMIZATIONS.find(d => d.id == rowItem.id);
                                if (selectedExportItem != undefined)
                                    toExport.push(selectedExportItem)



                                let ancestors = findAncestor(selectedExportItem);
                                if (ancestors.length > 0)
                                    toExport = toExport.concat(ancestors);

                                customization_export(toExport);
                            }
                            else {
                                let exportItems = window.TOKEN_CUSTOMIZATIONS.find(d => d.id == rowItem.id)
                                let ancestors = findAncestor(exportItems);
                                exportItems = [exportItems].concat(ancestors);
                                customization_export(exportItems);
                            }
                        } else {
                            const listItemArray = [];
                            for (let i = 0; i < selectedItems.length; i++) {
                                let selectedRow = $(selectedItems[i]);
                                let selectedItem = find_sidebar_list_item(selectedRow);
                                const customization = find_token_customization(selectedItem.type, selectedItem.id);
                                if (customization != undefined)
                                    listItemArray.push(customization);
                            }
                            let exportItems = [];
                            for (let index = 0; index < listItemArray.length; index++) {
                                let itemToExport = listItemArray[index];
                                exportItems.push(itemToExport);
                                let ancestors = findAncestor(itemToExport);
                                exportItems = exportItems.concat(ancestors);
                            }
                            exportItems = exportItems.filter((obj, index, arr) => {
                                const firstIndex = arr.findIndex(o => { return JSON.stringify(o) === JSON.stringify(obj) }) 
                                return firstIndex === index;
                            });
                            customization_export(exportItems);
                        } 
                    }
                };
            }
            if (rowItem.isTypeMonster() || rowItem.isTypeOpen5eMonster()){
                menuItems["copyDDBToken"] = {
                    name: 'Copy to My Tokens',
                    callback: function(itemKey, opt, originalEvent) {
                        const selectedItems = $('#tokens-panel .selected');

                        if (!selectedItems.length) {
                            let itemToPlace = find_sidebar_list_item(opt.$trigger);
                            create_token_copy_inside(itemToPlace, rowItem.isTypeOpen5eMonster());
                        } else {
                            const open5eArray = [];
                            const ddbArray = [];
                            for (let i = 0; i < selectedItems.length; i++) {
                                let selectedRow = $(selectedItems[i]);
                                let selectedItem = find_sidebar_list_item(selectedRow);
                                if (selectedItem.isTypeMonster())
                                    ddbArray.push(selectedItem);
                                else if (selectedItem.isTypeOpen5eMonster())
                                    open5eArray.push(selectedItem);
                            }

                            const monsterIds = ddbArray.map((d) => {
                                return d.id;
                            })

                            const open5eIds = open5eArray.map((d) => {
                                return d.id;
                            })
                            window.completedTokenCopies = {
                                current: 0,
                                total: ddbArray.length + open5eArray.length
                            };
                            build_import_loading_indicator('Fetching Statblock Info');
                            fetch_monsters(monsterIds, function (response) {
                                if (response !== false) {
                                    update_monster_item_cache(response.map(m => SidebarListItem.Monster(m)), function(){
                                        for (let index = 0; index < ddbArray.length; index++) {
                                            let itemToPlace = ddbArray[index];
                                            create_token_copy_inside(itemToPlace, false);
                                        }
                                    });
                                }
                            }, false)
                            fetch_monsters(open5eIds, function (response) {
                                if (response !== false) {
                                    update_open5e_item_cache(response.map(m => SidebarListItem.open5eMonster(m)), function(){
                                        for (let index = 0; index < open5eArray.length; index++) {
                                            let itemToPlace = open5eArray[index];
                                            create_token_copy_inside(itemToPlace, true);
                                        }
                                    });
                                }
                            }, true)


                        } 
                    }
                }
            }
            if (rowItem.isTypeMyToken() || rowItem.isTypeBuiltinToken() || rowItem.isTypeDDBToken()){
                menuItems["duplicateMyToken"] = {
                    name: rowItem.isTypeMyToken()  ? 'Duplicate' : 'Copy to My Tokens',
                    callback: function(itemKey, opt, originalEvent) {                      
                        const selectedItems = $('#tokens-panel .selected');

                        if (!selectedItems.length) {
                            let itemToPlace = find_sidebar_list_item(opt.$trigger);
                            duplicate_my_token(itemToPlace, false);
                        } else {
                            const listItemArray = [];
                            for (let i = 0; i < selectedItems.length; i++) {
                                let selectedRow = $(selectedItems[i]);
                                let selectedItem = find_sidebar_list_item(selectedRow);
                                if (selectedItem.isTypeMyToken() || selectedItem.isTypeBuiltinToken() || selectedItem.isTypeDDBToken())
                                    listItemArray.push(selectedItem);
                            }
                            for (let index = 0; index < listItemArray.length; index++) {
                                let itemToPlace = listItemArray[index];
                                const skipDidChange = index < listItemArray.length - 1;
                                duplicate_my_token(itemToPlace, skipDidChange);
                            }
                        } 
 
                    }
                }
            }
            if (!selectedClicked && (rowItem.isTypeFolder() || rowItem.isTypePC() || rowItem.isTypeEncounter())){
                menuItems["border"] = "---";

                menuItems['Hide/Reveal'] = {
                    name: (window.hiddenFolderItems.indexOf(rowItem.id) > -1) ? "Reveal in menu" : "Hide in menu",
                    callback: function(itemKey, opt, originalEvent) {
                        let itemToHide = find_sidebar_list_item(opt.$trigger);
                    
                        const index = window.hiddenFolderItems.indexOf(itemToHide.id);
                        if (index > -1) { 
                            window.hiddenFolderItems.splice(index, 1); 
                        }
                        else{
                            window.hiddenFolderItems.push(itemToHide.id);
                        }
                        
                        localStorage.setItem(`${window.gameId}.hiddenFolderItems`, JSON.stringify(window.hiddenFolderItems));
                        let buttonClicked = $('.temporary-visible').length>0;
                        redraw_token_list($('[name="token-search"]').val());
                        if(buttonClicked){
                            $('.sidebar-panel-body .hidden-sidebar-item').toggleClass('temporary-visible', true);
                        }
                    }
                }
            }

            if (rowItem.canDelete()) {

                if((!rowItem.isTypeFolder() && !rowItem.isTypeEncounter()))
                    menuItems["border"] = "---";

                // not a built in folder or token, add an option to delete
                menuItems["delete"] = {
                    name: "Delete",
                    callback: function(itemKey, opt, originalEvent) {
                        const listItemArray = [];
                        const selectedItems = $('#tokens-panel .selected');

                        if (!selectedItems.length) {
                            let itemToDelete = find_sidebar_list_item(opt.$trigger);
                            delete_item(itemToDelete);
                        } else {
                            const listItemArray = [];
                            for (let i = 0; i < selectedItems.length; i++) {
                                let selectedRow = $(selectedItems[i]);
                                let selectedItem = find_sidebar_list_item(selectedRow);
                                if(selectedItem.canDelete())
                                    listItemArray.push(selectedItem);
                                
                            }
                            if (confirm(`This will delete ${listItemArray.length} tokens. Are you sure you want to delete all of these tokens?`)) {
                            
                                for (let index = 0; index < listItemArray.length; index++) {
                                    delete_item(listItemArray[index], false);
                                }
                                did_change_mytokens_items();
                            }
                        } 
                    }
                };
            }


            if (Object.keys(menuItems).length === 0) {
                menuItems["not-allowed"] = {
                    name: "You are not allowed to configure this item",
                    disabled: true
                };
            }
            return { items: menuItems };
        }
    });
}
/**
 * Creates an "Encounter" folder within another "Encounter" folder
 * @param listItem {SidebarListItem} The folder to create a new folder within
 */
function create_encounter_folder_inside(listItem) {
    if (!listItem.isTypeFolder() || !listItem.fullPath().startsWith(RootFolder.Encounters.path)) {
        console.warn("create_mytoken_folder_inside called with an incorrect item type", listItem);
        return;
    }

    let newFolderName = "New Folder";
    let newFolderCount = window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.tokenType === ItemType.Folder && tc.name().startsWith(newFolderName))
        .length;
    if (newFolderCount > 0) {
        newFolderName += ` ${newFolderCount + 1}`;
    }
    let newFolder = TokenCustomization.Folder(uuid(), listItem.id, RootFolder.Encounters.id, { name: newFolderName });
    persist_token_customization(newFolder, function(didSucceed, errorType) {
        if (didSucceed) {
                did_change_mytokens_items();
                let newListItem = window.tokenListItems.find(li => li.type === ItemType.Folder && li.id === newFolder.id);
                display_folder_configure_modal(newListItem);
                expand_all_folders_up_to_item(newListItem);
        } else {
            showError(errorType, "create_mytoken_folder_inside failed to create a new folder");
        }
    });
}
/**
 * Creates a "Players" folder within another "Players" folder
 * @param listItem {SidebarListItem} The folder to create a new folder within
 */
function create_player_folder_inside(listItem) {
    if (!listItem.isTypeFolder() || !listItem.fullPath().startsWith(RootFolder.Players.path)) {
        console.warn("create_mytoken_folder_inside called with an incorrect item type", listItem);
        return;
    }

    let newFolderName = "New Folder";
    let newFolderCount = window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.tokenType === ItemType.Folder && tc.name().startsWith(newFolderName))
        .length;
    if (newFolderCount > 0) {
        newFolderName += ` ${newFolderCount + 1}`;
    }
    let newFolder = TokenCustomization.Folder(uuid(), listItem.id, RootFolder.Players.id, { name: newFolderName });
    persist_token_customization(newFolder, function(didSucceed, errorType) {
        if (didSucceed) {
                did_change_mytokens_items();
                let newListItem = window.tokenListItems.find(li => li.type === ItemType.Folder && li.id === newFolder.id);
                display_folder_configure_modal(newListItem);
                expand_all_folders_up_to_item(newListItem);
        } else {
            showError(errorType, "create_mytoken_folder_inside failed to create a new folder");
        }
    });
}
/**
 * Creates a "My Tokens" folder within another "My Tokens" folder
 * @param listItem {SidebarListItem} The folder to create a new folder within
 */
function create_mytoken_folder_inside(listItem, options = {}) {
    if (!listItem.isTypeFolder() || !listItem.fullPath().startsWith(RootFolder.MyTokens.path)) {
        console.warn("create_mytoken_folder_inside called with an incorrect item type", listItem);
        return;
    }

    const { name: desiredName, skipModal = false, skipDidChange = false, skipPersist = false, onCreated } = typeof options === "object" && options !== null ? options : {};

    let newFolderName;
    if (typeof desiredName === "string" && desiredName.trim()) {
        const baseName = desiredName.trim();
        const siblingNames = window.TOKEN_CUSTOMIZATIONS
            .filter(tc => tc.tokenType === ItemType.Folder && tc.parentId === listItem.id)
            .map(tc => (typeof tc.name === "function" ? tc.name() : tc.tokenOptions?.name || "").toLowerCase());
        newFolderName = baseName;
        let suffix = 2;
        while (siblingNames.includes(newFolderName.toLowerCase())) {
            newFolderName = `${baseName} ${suffix}`;
            suffix += 1;
        }
    } else {
        newFolderName = "New Folder";
        let newFolderCount = window.TOKEN_CUSTOMIZATIONS
            .filter(tc => tc.tokenType === ItemType.Folder && tc.parentId === listItem.id && tc.name().startsWith(newFolderName))
            .length;
        if (newFolderCount > 0) {
            newFolderName += ` ${newFolderCount + 1}`;
        }
    }
    let newFolder = TokenCustomization.Folder(uuid(), listItem.id, RootFolder.MyTokens.id, { name: newFolderName });
    if(skipPersist){
        window.TOKEN_CUSTOMIZATIONS.push(newFolder);
        return newFolder;
    }
    
    
    persist_token_customization(newFolder, function(didSucceed, errorType) {
        if (didSucceed) {
                if (!skipDidChange) {
                    did_change_mytokens_items();
                }
                let newListItem = window.tokenListItems.find(li => li.type === ItemType.Folder && li.id === newFolder.id);
                if (newListItem) {
                    if (!skipModal) {
                        display_folder_configure_modal(newListItem);
                    }
                    if (!skipDidChange) {
                        expand_all_folders_up_to_item(newListItem);
                    }
                }
                if (typeof onCreated === "function") {
                    onCreated(newListItem, newFolder);
                }
        } else {
            showError(errorType, "create_mytoken_folder_inside failed to create a new folder");
        }
    });
    return newFolder;
}

function delete_mytokens_folder_and_everything_in_it(listItem) {
    build_import_loading_indicator('Deleting Folder and Contents');
    noisy_log("delete_mytokens_folder_and_everything_in_it about to delete all tokens with parentId", listItem.id);
    setTimeout(() => {
        delete_token_customization_by_parent_id(listItem.id, function (deletedChildren, deletedChildrenErrorType) {
            if (deletedChildren) {
                noisy_log("delete_mytokens_folder_and_everything_in_it successfully deleted all children. about to delete the folder with id", listItem.id);
                delete_token_customization_by_type_and_id(listItem.type, listItem.id, function (deletedFolder, deletedFolderErrorType) {
                    did_change_mytokens_items();
                    expand_all_folders_up_to_item(listItem);
                    if (deletedFolder) {
                        noisy_log("delete_mytokens_folder_and_everything_in_it successfully deleted the folder with id", listItem.id);
                    } else {
                        showError(deletedFolderErrorType, "delete_mytokens_folder_and_everything_in_it failed to delete the folder with id", listItem.id);
                    }
                    $("body>.import-loading-indicator").remove();
                });
            } else {
                did_change_mytokens_items();
                expand_all_folders_up_to_item(listItem);
                showError(deletedChildrenErrorType, "delete_mytokens_within_folder failed to delete token customizations");
                $("body>.import-loading-indicator").remove();
            }
        })
    }, 0);

   
}

function move_mytokens_to_parent_folder_and_delete_folder(listItem, callback) {
    // this is different from move_mytokens_folder in that it moved everything out of listItem

    noisy_log("move_mytokens_to_parent_folder_and_delete_folder about to move all items out of", listItem.id);
    window.TOKEN_CUSTOMIZATIONS.forEach(tc => {
        if (tc.parentId === listItem.id) {
            tc.parentId = listItem.parentId;
        }
    });
    let index = window.TOKEN_CUSTOMIZATIONS.findIndex(tc => tc.tokenType === listItem.type && tc.id === listItem.id);
    if (index >= 0) {
        noisy_log(window.TOKEN_CUSTOMIZATIONS.length);
        window.TOKEN_CUSTOMIZATIONS.splice(index, 1);
        noisy_log(window.TOKEN_CUSTOMIZATIONS.length);
    } else {
        noisy_log("move_mytokens_to_parent_folder_and_delete_folder could not find customization with id", listItem.id);
    }
    persist_all_token_customizations(window.TOKEN_CUSTOMIZATIONS, function (didSucceed, errorType) {
        if (didSucceed) {
            noisy_log("move_mytokens_to_parent_folder_and_delete_folder successfully moved all children up one level and deleted folder with id", listItem.id);
        } else {
            showError(errorType, "move_mytokens_to_parent_folder_and_delete_folder failed to move all items out of", listItem.id);
        }
        callback(didSucceed, errorType);
    });
}

/**
 * Creates a new "My Token" object within a folder
 * @param listItem {SidebarListItem} the folder item to create a token in
 */
function create_token_inside(listItem, tokenName = "New Token", tokenImage = '', type='', options = undefined, statBlock = undefined, skipDidChange = false, skipPersist = false) {
    if (!listItem.isTypeFolder() || !listItem.fullPath().startsWith(RootFolder.MyTokens.path)) {
        console.warn("create_token_inside called with an incorrect item type", listItem);
        return;
    }

    let newTokenName = tokenName;
    const newTokenCount = window.TOKEN_CUSTOMIZATIONS
        .filter(tc => tc.parentId === listItem.id && tc.name().startsWith(newTokenName))
        .length;


    // let folderPath = listItem.fullPath().replace(RootFolder.MyTokens.path, "");
    // let newTokenCount = mytokens.filter(t => t.folderPath === folderPath && t.name.startsWith(newTokenName)).length;
    noisy_log("newTokenCount", newTokenCount);
    if (newTokenCount > 0) {
        newTokenName += ` ${newTokenCount + 1}`;
    }

    let customization = TokenCustomization.MyToken(
        uuid(),
        listItem.id,
        { name: newTokenName,
          alternativeImages: tokenImage != '' ? [tokenImage] : []
        },
    );

    if(['.mp4', '.webm', '.m4v'].some(d => type.includes(d))){
        customization.tokenOptions.videoToken = true;
    }
    if(options != undefined){
        customization.tokenOptions = $.extend(true, {}, 
            customization.tokenOptions,
            options,
            {alternativeImages: options.alternativeImages?.length > 0 ? options.alternativeImages : options.imgsrc != '' ? [options.imgsrc] : []}
        );
    }

    if(statBlock != undefined){
        window.JOURNAL.notes[customization.id] = {
            id: customization.id,
            plain: statBlock,
            player: true,
            statBlock: true,
            text: statBlock
        };
        window.JOURNAL.persist();
        customization.tokenOptions.statBlock = customization.id;
    }
    if (window.completedTokenCopies) {
        window.completedTokenCopies.current += 1;
        window.TOKEN_CUSTOMIZATIONS.push(customization);
        if (window.completedTokenCopies.current >= window.completedTokenCopies.total) {
            persist_all_token_customizations(window.TOKEN_CUSTOMIZATIONS, function () {
                did_change_mytokens_items();
            })
            delete window.completedTokenCopies;

        } 
        return;
    }
    if (skipPersist){
        window.TOKEN_CUSTOMIZATIONS.push(customization);
        return
    }
    persist_token_customization(customization, function (didSucceed, error) {
        if (skipDidChange)
            return;
        noisy_log("create_token_inside created a new item", customization);
        did_change_mytokens_items();
        const newItem = window.tokenListItems.find(li => li.type === ItemType.MyToken && li.id === customization.id);
        if (didSucceed && newItem) {
            if(tokenImage == ''){
                display_token_configuration_modal(newItem);
            } 
        } else {    
            showError(error, "Failed to create My Token", customization);
        }
    });
}

/**
 * presents a SidebarPanel modal for configuring the given item
 * @param listItem {SidebarListItem} the item to configure
 * @param placedToken {undefined|Token} the token object that is on the scene
 */
function display_aoe_token_configuration_modal(listItem, placedToken = undefined) {
    switch (listItem?.type) {
        case ItemType.Aoe:
            break;
        default:
            console.warn("display_token_configuration_modal was called with incorrect item type", listItem);
            return;
    }
    let customization;
    try {
        customization = find_or_create_token_customization(listItem.type, listItem.id, RootFolder.Monsters.id, RootFolder.Monsters.id);
    } catch (error) {
        showError(error, "display_token_configuration_modal failed to create a customization object for listItem:", listItem);
        return;
    }
    // close any that are already open just to be safe
    close_sidebar_modal();
    let sidebarPanel = new SidebarPanel("token-configuration-modal");
    display_sidebar_modal(sidebarPanel);

    let name = listItem.name;
    let tokenSize = token_size_for_item(listItem) * window.CURRENT_SCENE_DATA.fpsq;
    sidebarPanel.updateHeader(name, "Select size and drag out style");


    sidebarPanel.inputWrapper.append("");
    sidebarPanel.inputWrapper.append(`
        <div class="token-image-modal-url-label-wrapper">
            <div class='token-image-modal-footer-title image-size-title'>Token Size</div>
            <input min='5' id='aoe_feet_height' value='${tokenSize}' maxlength='4' type='number' step='${window.CURRENT_SCENE_DATA.fpsq}' />
        </div>
    `);
    $("#aoe_feet_height").on("input", mydebounce(() => {
        const value = $("#aoe_feet_height").val();
        listItem.size = Math.round(parseInt(value) / window.CURRENT_SCENE_DATA.fpsq);
        redraw_token_list_item(listItem);
    }, 200));
    $("#aoe_feet_height").keydown(function(e) {
        if (e.key === "Enter") {
            close_sidebar_modal();
        } else if (e.key === "Escape") {
            $(e.target).blur();
        }
    });
        // token options override
    let tokenOptionsButton = build_override_token_options_button(sidebarPanel, listItem, placedToken, customization.tokenOptions, function(name, value) {
        customization.setTokenOption(name, value);
    }, function () {
        display_aoe_token_configuration_modal(listItem, placedToken);
        persist_token_customization(customization);
    });

    sidebarPanel.inputWrapper.append(tokenOptionsButton);
    sidebarPanel.inputWrapper.append(`<br />`);
    redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
}

/**
 * presents a SidebarPanel modal for configuring the given item
 * @param listItem {SidebarListItem} the item to configure
 * @param placedToken {undefined|Token} the token object that is on the scene
 */
 function display_token_configuration_modal(listItem, placedToken, selectedTokenImage, redrawPanel) {
    switch (listItem?.type) {
        case ItemType.MyToken:
        case ItemType.Monster:
        case ItemType.Open5e:
        case ItemType.BuiltinToken:
        case ItemType.DDBToken:
        case ItemType.PC:
            break;
        default:
            console.warn("display_token_configuration_modal was called with incorrect item type", listItem);
            return;
    }

    let customization;
    try {
        let rootId = RootFolder.allValues().find(d => listItem.folderPath.includes(d.path) && d.name != '')?.id;
        customization = find_or_create_token_customization(listItem.type, listItem.id, listItem.parentId, rootId);
    } catch (error) {
        showError(error, "display_token_configuration_modal failed to create a customization object for listItem:", listItem);
        return;
    }

    customization.parentId = listItem.parentId;
    listItem.rootId = listItem.rootId;
    // close any that are already open just to be safe
    let sidebarPanel;
    let name = listItem.name;
    if(!selectedTokenImage && !redrawPanel){ 
        close_sidebar_modal();
        sidebarPanel = new SidebarPanel("token-configuration-modal");
        
        display_sidebar_modal(sidebarPanel);

        sidebarPanel.updateHeader(name, "", "When placing tokens, one of these images will be chosen at random. Right-click an image for more options.");
        redraw_token_images_in_modal(sidebarPanel, listItem, placedToken, undefined, selectedTokenImage);
    
        // add a "remove all" button between the body and the footer
        if(!listItem?.isTypeBuiltinToken() && !listItem?.isTypeDDBToken()){
            let removeAllButton = build_remove_all_images_button(sidebarPanel, listItem, placedToken);
            sidebarPanel.body.after(removeAllButton);
            if (alternative_images_for_item(listItem).length === 0) {
                $('#token-configuration-modal .token-image-modal-remove-all-button').hide();
            }
        }

    }
    else{
        sidebarPanel = redrawPanel;
    }
   
    let targetOptions = customization.tokenOptions;
    if(selectedTokenImage){
        if(customization.tokenOptions.alternativeImagesCustomizations == undefined)
            customization.tokenOptions.alternativeImagesCustomizations = {};
        targetOptions = $.extend(true, {}, 
            customization.tokenOptions,
            customization.tokenOptions.alternativeImagesCustomizations[selectedTokenImage]
        )
    }

    let inputWrapper = sidebarPanel.inputWrapper;
    inputWrapper.empty();

    // we want this as a function so we can easily update the label as the user adds/removes images
    const determineLabelText = function() {
        if (alternative_images_for_item(listItem).length === 0) {
            return "Replace The Default Image";
        } else {
            return "Add More Custom Images";
        }
    }
    const debounceRedrawToken = mydebounce((sidebarPanel, listItem, placedToken) => {
        redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
    }, 100)
    // images
    let addImageUrl = async function (newImageUrl, type='') {
        const redraw = await customization.alternativeImages().length === 0;  // if it's the first custom image we need to redraw the entire body; else we can just append new ones
        const didAdd = await customization.addAlternativeImage(newImageUrl);
        if (!didAdd) {
            return; // no need to do anything if the image wasn't added. This can happen if they accidentally hit enter a few times which would try to add the same url multiple times
        }
        if(listItem.type == ItemType.PC ){
            const id = targetOptions.id;
            let token = window.all_token_objects[id]
            if (token)
                window.all_token_objects[id].options.alternativeImages = targetOptions.alternativeImages;
           
            token = window.TOKEN_OBJECTS[id]
            if (token){
                token.options.alternativeImages = targetOptions.alternativeImages;
                token.sync()
            }
        }
        if(['.mp4', '.webm', '.m4v'].some(d => type.includes(d))){
            targetOptions.videoToken = true;
        }
        persist_token_customization(customization);
        if (redraw) {
            debounceRedrawToken(sidebarPanel, listItem, placedToken);
            let listingImage = (targetOptions?.alternativeImages && targetOptions?.alternativeImages[0] != undefined) ? targetOptions?.alternativeImages[0] : listItem.image;     
           

            let rowImage;
            let alt = $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).attr('alt')
            let video = false;
            if(customization?.tokenOptions?.videoToken == true || (['.mp4', '.webm', '.m4v'].some(d => newImageUrl.includes(d)))){
                rowImage = $(`<video disableRemotePlayback muted loading='lazy' data-src='${newImageUrl}' class='token-image video-listing' alt='${alt}'>`);
                video = true;
            } 
            else{
                rowImage = $(`<img loading='lazy' data-src='${newImageUrl}' class='token-image' alt='${alt}'>`);
            }      
            $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).replaceWith(rowImage);
            updateTokenSrc(newImageUrl, rowImage, video);
        } else {
            sidebarPanel.body.append(build_token_div_for_sidebar_modal(newImageUrl, listItem, placedToken));
        }
        $('#token-configuration-modal .token-image-modal-remove-all-button').show();
        inputWrapper.find(".token-image-modal-url-label-add-wrapper > .token-image-modal-url-label-wrapper > .token-image-modal-footer-title").text(determineLabelText());
    };
    window.currentAddImageUrl = addImageUrl;
    // MyToken name input handler
    const rename = async function(newName) {
        if (newName !== undefined && newName.length > 0) {
            noisy_log("update token name to", newName);
            customization.setTokenOption("name", newName);
            persist_token_customization(customization);
            sidebarPanel.updateHeader(newName, "", "When placing tokens, one of these images will be chosen at random. Right-click an image for more options.");
            redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
            did_change_mytokens_items();
            expand_all_folders_up_to_id(customization.id);
        }
    };

    if(!listItem?.isTypeBuiltinToken() && !listItem?.isTypeDDBToken()){
        let imageUrlInput = sidebarPanel.build_image_url_input(determineLabelText(), addImageUrl);
        inputWrapper.append(imageUrlInput);
        const dropboxOptions = dropBoxOptions(function(links){
            for(let i = 0; i<links.length; i++){
               addImageUrl(links[i].link)
            }
        }, true);
        const dropboxButton = createCustomDropboxChooser('', dropboxOptions);
        const oneDriveButton = createCustomOnedriveChooser('', function(links){
            for(let i = 0; i<links.length; i++){
               addImageUrl(links[i].link, links[i].type)
            }    
        }, 'multiple')
        const avttButton = createCustomAvttChooser('', function (links) {
            for (let i = 0; i < links.length; i++) {
                addImageUrl(links[i].link)
            }  
        }, [avttFilePickerTypes.VIDEO, avttFilePickerTypes.IMAGE]);
        dropboxButton.toggleClass('token-row-button', true);
        oneDriveButton.toggleClass('token-row-button', true);
        avttButton.toggleClass('token-row-button', true);
        
        inputWrapper.append(dropboxButton, avttButton, oneDriveButton);

        
    }
    if(listItem?.isTypeMonster()){
        const includeDDBImage = {
            name: "includeDDB",
            label: "Include DDB Image",
            type: 'dropdown',
            options: [
                { value: 'fullAvatarImage', label: 'Full Size and Token/Avatar Image', description: "Include monster's default avatar and/or full image when enabled. When disabled will only have the avatar image if no custom images are added." },
                { value: 'fullImage', label: 'Full Size Image', description: "Include monster's default avatar and/or full image when enabled. When disabled will only have the avatar image if no custom images are added." },
                { value: 'avatarImage', label: 'Token/Avatar Image', description: "Include monster's default avatar and/or full image when enabled. When disabled will only have the avatar image if no custom images are added." },
                { value: false, label: 'Disabled', description: "Include monster's default avatar and/or full image when enabled. When disabled will only have the avatar image if no custom images are added." }
            ],
            defaultValue: false
        };
        const isIncludeDDB = customization?.allCombinedOptions()?.includeDDB;
        const includeDDBToggle = build_dropdown_input(includeDDBImage, isIncludeDDB, function (key, value) {
            customization.setTokenOption(key, value);
            persist_token_customization(customization);
            redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
        });
        inputWrapper.append(includeDDBToggle);
    }


    if(!listItem?.isTypeBuiltinToken() && !listItem?.isTypeDDBToken()){
        const videoTokenSetting = {
            name: "videoToken",
            label: "Video Token",
            type: 'toggle',
            options: [
                { value: true, label: 'Enabled', description: "Token is using a video file for an image. Use this if the URL does not have the file extention at the end (webm, mp4, m4v, etc.)." },
                { value: false, label: 'Disabled', description: "The Token is using an image file for it's image (png, jpg, gif, etc.)" }
            ],
            defaultValue: false
        };
        const isVideoToken = (customization?.tokenOptions?.videoToken === true);
        const videoToggle =  build_toggle_input(videoTokenSetting, isVideoToken, function (isVideoKey, isVideoValue) {
            customization.setTokenOption(isVideoKey, isVideoValue);
            persist_token_customization(customization);     
            redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
            
            let rowImage;
            let alt = $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).attr('alt')
            let listingImage = (targetOptions?.alternativeImages && targetOptions?.alternativeImages[0] != undefined) ? targetOptions?.alternativeImages[0] : listItem.image;
            
            let video=false;
            if(isVideoValue || (['.mp4', '.webm', '.m4v'].some(d => listingImage.includes(d)))){
                rowImage = $(`<video disableRemotePlayback muted data-src='${listingImage}' loading='lazy' class='token-image video-listing' alt='${alt}'>`);
                video = true;
            } 
            else{
                rowImage = $(`<img loading='lazy' data-src='${listingImage}' class='token-image' alt='${alt}'>`);
            }      
            $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).replaceWith(rowImage);         
            updateTokenSrc(listingImage, rowImage, video);
        });
        inputWrapper.append(videoToggle);
    }



    if(!listItem.isTypePC()){
        let has_note = (customization.id in window.JOURNAL.notes);

        let editNoteButton = $(`<button class="custom-stat-buttons icon-note material-icons">
                <span style='font-family:Roboto,Open Sans,Helvetica,sans-serif;'>
                    Create Custom Statblock
                </span>
            </button>`)
        if(has_note){
            let viewNoteButton = $(`<button class="custom-stat-buttons icon-view-note material-icons"><span style='font-family:Roboto,Open Sans,Helvetica,sans-serif;'>View Custom Statblock</span></button>`)      
            let deleteNoteButton = $(`<button class="custom-stat-buttons icon-note-delete material-icons"><span style='font-family:Roboto,Open Sans,Helvetica,sans-serif;'>Delete Custom Statblock</span></button>`)
            editNoteButton = $(`<button class="custom-stat-buttons icon-note material-icons"><span style='font-family:Roboto,Open Sans,Helvetica,sans-serif;'>Edit Custom Statblock</span></button>`)
            inputWrapper.append(viewNoteButton);
            inputWrapper.append(editNoteButton);        
            inputWrapper.append(deleteNoteButton);  
            viewNoteButton.off().on("click", function(){
                window.JOURNAL.display_note(customization.id, true);
            });
            deleteNoteButton.off().on("click", function(){
                if (window.confirm(`Are you sure you want to delete this custom statblock?`)) {
                    if(customization.id in window.JOURNAL.notes){
                        delete window.JOURNAL.notes[customization.id];
                        window.JOURNAL.persist();
                    }
                    delete customization.tokenOptions.statBlock; 
                    persist_token_customization(customization);
                    display_token_configuration_modal(listItem, placedToken)
                }
            });
        }
        else {
            inputWrapper.append(editNoteButton);
        }

        editNoteButton.off().on("click", function(){
            if (!(customization.id in window.JOURNAL.notes)) {
                window.JOURNAL.notes[customization.id] = {
                    title: listItem.name,
                    text: '',
                    plain: '',
                    player: true
                }     
            }else{
                window.JOURNAL.notes[customization.id].title = listItem.name;
            }
            if(customization.tokenOptions.statBlock != customization.id){
                customization.tokenOptions.statBlock = customization.id;
                persist_token_customization(customization);
                display_token_configuration_modal(listItem, placedToken);
            }
            window.JOURNAL.edit_note(customization.id, true, {listItem: listItem, customization: customization});
        });
    }
   
    if (listItem.isTypeMyToken() || listItem.isTypePC()) {

        // MyToken name
        inputWrapper.append($(`<div class="token-image-modal-footer-title" style="width:100%;padding-left:0px">Token Name</div>`));
        let nameInput = $(`<input data-previous-name="${name}" title="token name" placeholder="my token name" name="addCustomName" type="text" style="width:100%" value="${name === undefined ? '' : name}" />`);
        nameInput.on('keyup', function (event) {
            if (event.key === "Enter" && event.target.value !== undefined && event.target.value.length > 0) {
                rename(event.target.value);
            } else if (event.key === "Escape") {
                $(event.target).blur();
            }
        });
        nameInput.on('focusout', function (event) {
            rename(event.target.value);
        });
        inputWrapper.append(nameInput);
    }

    if (typeof customization !== "object") {
        console.error("Ummm... we somehow don't have a TokenCustomization object?", customization, listItem);
        return;
    }

    // token size
    let tokenSizes = [];
    if (placedToken) {
        tokenSizes.push(... Object.values(placedToken.numberOfGridSpaces()));
    } else {
        tokenSizes.push(token_size_for_item(listItem, selectedTokenImage))
    }
     noisy_log("TOKENSIZES", tokenSizes);
     let tokenSizeInput = build_token_size_input(tokenSizes, function (newSize) {
        noisy_log("TOKEN NEW SIZES", newSize);
        customization.setTokenOption("tokenSize", newSize);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    });
    inputWrapper.append(tokenSizeInput);

    // image scale
    let startingScale = targetOptions.imageSize ?? 1;
    let imageScaleWrapper = build_token_image_scale_input(startingScale, false, function (imageSize) {
        customization.setTokenOption("imageSize", imageSize);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    });
    inputWrapper.append(imageScaleWrapper);

    let startingOffsetX = targetOptions.offset?.x ?? 0;
    let offsetXWrapper = build_token_num_input(startingOffsetX, false, 'Image Offset X', "", "", 1, function (offsetX) {
        const selectedTokenImage = $('.example-token.selected .div-token-image').attr('data-src');
        const options = customization.tokenOptions;
        if(selectedTokenImage){
            options.alternativeImagesCustomizations = options.alternativeImagesCustomizations ?? {}
            options.alternativeImagesCustomizations[selectedTokenImage] = options.alternativeImagesCustomizations[selectedTokenImage] ?? {}
            options.alternativeImagesCustomizations[selectedTokenImage].offset = options.alternativeImagesCustomizations[selectedTokenImage].offset ?? {x: 0, y: 0}
        } else{
            options.offset = options.offset ?? {x: 0, y: 0}
        }
        customization.setTokenOption('offset.x', offsetX)
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    }, "Adjust the X position of the image. Larger values moves the image right, smaller left.");
    inputWrapper.append(offsetXWrapper);

    let startingOffsetY = targetOptions.offset?.y ?? 0;
    let offsetYWrapper = build_token_num_input(startingOffsetY, false, 'Image Offset Y', "", "", 1, function (offsetY) {
        const selectedTokenImage = $('.example-token.selected .div-token-image').attr('data-src');
        const options = customization.tokenOptions;
        if(selectedTokenImage){
            options.alternativeImagesCustomizations = options.alternativeImagesCustomizations ?? {}
            options.alternativeImagesCustomizations[selectedTokenImage] = options.alternativeImagesCustomizations[selectedTokenImage] ?? {}
            options.alternativeImagesCustomizations[selectedTokenImage].offset = options.alternativeImagesCustomizations[selectedTokenImage].offset ?? {x: 0, y: 0}
        } else{
            options.offset = options.offset ?? {x: 0, y: 0}
        }
        customization.setTokenOption('offset.y', offsetY)
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    }, "Adjust the Y position of the image. Larger values moves the image up, smaller down.");
    inputWrapper.append(offsetYWrapper);


    let startingImageZoom = targetOptions.imageZoom ?? 0;
    let imageZoomWrapper = build_token_num_input(startingImageZoom, false, 'Image Zoom %', -100, '', 5, function (imageZoom) { 
        customization.setTokenOption("imageZoom", imageZoom);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);  
    }, "This will adjust the zoom of the image. Different clipping will happen based on token style.");
    inputWrapper.append(imageZoomWrapper);

    let startingTokenFlip = targetOptions.tokenFlip ?? 0;
    let tokenFlipWrapper = build_token_flip_input(startingTokenFlip, function (tokenFlip) { 
        customization.setTokenOption("tokenFlip", tokenFlip);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);  
    });
    inputWrapper.append(tokenFlipWrapper);
     
    let startingOpacity = targetOptions.imageOpacity ?? 1;
    let opacityWrapper = build_token_num_input(startingOpacity, tokens,  'Image Opacity', 0, 1, 0.1, function (opacity) {
        customization.setTokenOption("imageOpacity", opacity);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    }, "This will adjust the image opacity. Accepted values between 0 and 1, 0 being fully transparent.");
    inputWrapper.append(opacityWrapper);

    let startingHeading = targetOptions.imageHeading ?? 0;
    let headingWrapper = build_token_num_input(startingHeading, tokens,  'Image Heading', 0, 360, 1, function (heading) {
        customization.setTokenOption("imageHeading", heading);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    }, "This will adjust the default image direction/rotation. This affects where the 'look here' rotation and arrow key rotation uses as the token facing direction. Default token facing is down.");
    inputWrapper.append(headingWrapper);

    // border color
    if(listItem.isTypePC() && targetOptions.playerThemeBorder != false){
        customization.setTokenOption('color', color_from_pc_object(find_pc_by_player_id(listItem.id)));
    }

    const color = targetOptions.color || random_token_color();
    const borderColorWrapper = build_token_border_color_input(color, function (newColor, eventType) {
        customization.setTokenOption("color", newColor);
        persist_token_customization(customization);
        decorate_modal_images(sidebarPanel, listItem, placedToken);
    });
    borderColorWrapper.removeClass("border-color-wrapper"); // sets display:block!important; but we want to be able to hide this one

    const specificBorderColorValue = (typeof targetOptions.color === "string" && targetOptions.color.length > 0);
    if(listItem.isTypePC()){
        const playerThemeColorSetting = {
            name: 'playerThemeBorderColor',
            label: 'Player Border Color',
            type: 'dropdown',
            options: [
                { value: true, label: "Player Theme Color", description: "The token will use the player theme color." },
                { value: false, label: "Custom Color", description: "The token will use a specified border color." }
            ],
            defaultValue: true
        };
        const borderColorDropdown = build_dropdown_input(playerThemeColorSetting, specificBorderColorValue, function (useSpecificColorKey, newValue) {
            customization.setTokenOption("playerThemeBorder", newValue)
            if (newValue == 'true') {
                customization.setTokenOption("color", color_from_pc_object(find_pc_by_player_id(listItem.id)));
                persist_token_customization(customization);
                borderColorWrapper.hide();
                redraw_settings_panel_token_examples(customization.tokenOptions);
                decorate_modal_images(sidebarPanel, listItem, placedToken);
            } else {
                customization.setTokenOption("color", color);
                persist_token_customization(customization);
                borderColorWrapper.show();
            }
        });
        inputWrapper.append(borderColorDropdown);
    }
    else{
        const specificBorderColorSetting = {
            name: 'specificBorderColor',
            label: 'Specify Border Color',
            type: 'toggle',
            options: [
                { value: true, label: "Specific Color", description: "The token will use the specified color." },
                { value: false, label: "Round", description: "The token will use a random border color." }
            ],
            defaultValue: false
        };

        const borderColorToggle = build_toggle_input(specificBorderColorSetting, specificBorderColorValue, function (useSpecificColorKey, useSpecificColorValue) {
            if (useSpecificColorValue === true) {
                customization.setTokenOption("color", color);
                persist_token_customization(customization);
                borderColorWrapper.show();
            } else {
                customization.setTokenOption("color", undefined);
                persist_token_customization(customization);
                borderColorWrapper.hide();
            }
        });
        inputWrapper.append(borderColorToggle);
    }

    inputWrapper.append(borderColorWrapper);
    if (!specificBorderColorValue || (listItem.isTypePC() && targetOptions.playerThemeBorder != false)) {
        borderColorWrapper.hide();
    }
    //TO DO VISION UPDATE: add detection for pc/monsters
    if(targetOptions.devilsight?.feet == undefined){
        targetOptions.devilsight = {
            feet: '0',
            color: window.TOKEN_SETTINGS?.devilsight?.color ? window.TOKEN_SETTINGS?.devilsight?.color : 'rgba(142, 142, 142, 1)'
        }
    }
    if(targetOptions.truesight?.feet == undefined){
        targetOptions.truesight = {
            feet: '0',
            color: window.TOKEN_SETTINGS?.truesight?.color ? window.TOKEN_SETTINGS?.truesight?.color : 'rgba(142, 142, 142, 1)'
        }
    }
    let vision = {
        darkvision: 0,
        devilsight: 0,
        truesight: 0
    }
    if(listItem.isTypePC()){
        let pcData = find_pc_by_player_id(listItem.id);

        if(pcData.senses.length > 0)
        {
            const pcSenses = {
                darkvision: "darkvision",
                tremorsense: "darkvision",
                blindsight: "truesight",
                truesight: "truesight"
            }
            for(let i=0; i < pcData.senses.length; i++){
                const name = pcData.senses[i].name?.toLowerCase();
                const ftPosition = pcData.senses[i].distance.indexOf('ft.');
                const range = parseInt(pcData.senses[i].distance.slice(0, ftPosition));
                if(range > vision[pcSenses[name]])
                    vision[pcSenses[name]] = range;
            }
        }
    }
    else if(listItem.isTypeMonster() || listItem.isTypeOpen5eMonster()){
        vision = get_monster_senses(listItem.monsterData.senses);
    }
    if(targetOptions.vision?.feet == undefined){
        targetOptions.vision = {
            feet: vision.darkvision.toString(),
            color: window.TOKEN_SETTINGS?.vision?.color ? window.TOKEN_SETTINGS?.vision?.color : 'rgba(142, 142, 142, 1)'
        }
    }
    if(targetOptions.truesight?.feet == undefined){
        targetOptions.truesight = {
            feet: vision.truesight.toString(),
            color: (window.TOKEN_SETTINGS?.truesight?.color) ? window.TOKEN_SETTINGS.truesight.color : 'rgba(142, 142, 142, 1)'
        }
    }
    if(targetOptions.devilsight?.feet == undefined){

        targetOptions.devilsight = {
            feet: vision.devilsight.toString(),
            color: (window.TOKEN_SETTINGS?.devilsight?.color) ? window.TOKEN_SETTINGS.devilsight.color : 'rgba(142, 142, 142, 1)'
        }
    }
    if(targetOptions.light1?.feet == undefined){
        targetOptions.light1 = {
            feet: '0',
            color: window.TOKEN_SETTINGS?.light1?.color ? window.TOKEN_SETTINGS?.light1?.color : 'rgba(255, 255, 255, 1)'
        }
    }
    if(targetOptions.light2?.feet == undefined){
        targetOptions.light2 = {
            feet: '0',
            color: window.TOKEN_SETTINGS?.light2?.color ? window.TOKEN_SETTINGS?.light2?.color : 'rgba(142, 142, 142, 1)'
        }
    }

    const uniqueDevilsightFeet = targetOptions.devilsight.feet;
    const uniqueDevilsightColor = targetOptions.devilsight.color;
    const uniqueTruesightFeet = targetOptions.truesight.feet;
    const uniqueTruesightColor = targetOptions.truesight.color;
    const uniqueVisionFeet = targetOptions.vision.feet;
    const uniqueVisionColor = targetOptions.vision.color;
    const uniqueLight1Feet = targetOptions.light1.feet;
    const uniqueLight2Feet = targetOptions.light2.feet;
    const uniqueLight1Color = targetOptions.light1.color;
    const uniqueLight2Color = targetOptions.light2.color;

    const lightOption = {
    name: "auraislight",
    label: "Enable Token Vision/Light",
    type: "toggle",
    options: [
        { value: true, label: "Enable", description: "Token has light/vision." },
        { value: false, label: "Disable", description: "Token has no light/vision." }
    ],
    defaultValue: false
    };
    let auraIsLightEnabled = (targetOptions.auraislight != undefined) ? targetOptions.auraislight : true;
    let enabledLightInput = build_toggle_input( lightOption, auraIsLightEnabled, function(name, newValue) {
        noisy_log(`${name} setting is now ${newValue}`);
        customization.setTokenOption("auraislight", newValue);
        persist_token_customization(customization);
        if (newValue) {
            inputWrapper.find(".token-config-aura-wrapper.light").show();
        } else {
            inputWrapper.find(".token-config-aura-wrapper.light").hide();
        }
    });
   
    inputWrapper.append(enabledLightInput);


    let lightInputs = `<div class="token-config-aura-wrapper light"><div class="menu-vision-aura">
                    <h3 style="margin-bottom:0px;">Darkvision</h3>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                        <input class="vision-radius" name="vision" type="text" value="${uniqueVisionFeet}" style="width: 3rem" />
                    </div>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Color</div>
                        <input class="spectrum" name="visionColor" value="${uniqueVisionColor}" >
                    </div>
                </div>
                <div class="menu-vision-aura">
                    <h3 style="margin-bottom:0px;">Devilsight</h3>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                        <input class="vision-radius" name="devilsight" type="text" value="${uniqueDevilsightFeet}" style="width: 3rem" />
                    </div>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Color</div>
                        <input class="spectrum" name="devilsightColor" value="${uniqueDevilsightColor}" >
                    </div>
                </div>
                <div class="menu-vision-aura">
                    <h3 style="margin-bottom:0px;">Truesight</h3>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                        <input class="vision-radius" name="truesight" type="text" value="${uniqueTruesightFeet}" style="width: 3rem" />
                    </div>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Color</div>
                        <input class="spectrum" name="truesightColor" value="${uniqueTruesightColor}" >
                    </div>
                </div>
                <div class="menu-inner-aura">
                    <h3 style="margin-bottom:0px;">Inner Light</h3>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                        <input class="light-radius" name="light1" type="text" value="${uniqueLight1Feet}" style="width: 3rem" />
                    </div>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Color</div>
                        <input class="spectrum" name="light1Color" value="${uniqueLight1Color}" >
                    </div>
                </div>
                <div class="menu-outer-aura">
                    <h3 style="margin-bottom:0px;">Outer Light</h3>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                        <input class="light-radius" name="light2" type="text" value="${uniqueLight2Feet}" style="width: 3rem" />
                    </div>
                    <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                        <div class="token-image-modal-footer-title">Color</div>
                        <input class="spectrum" name="light2Color" value="${uniqueLight2Color}" >
                    </div>
                </div></div>`;

    inputWrapper.append(lightInputs);

    const visionAngleInput = build_token_vision_radius_input(targetOptions.visionAngle ?? 360, function (newDeg, persist = false) {
        customization.setTokenOption("visionAngle", newDeg);
        if (persist)
            persist_token_customization(customization);
    }, 'Token Vision Angle', 'visionAngle');
    inputWrapper.find(".token-config-aura-wrapper.light .menu-vision-aura").first().before(visionAngleInput);

    const lightAngleInput = build_token_vision_radius_input(targetOptions.lightAngle ?? 360, function (newDeg, persist = false) {
        customization.setTokenOption("lightAngle", newDeg);
        if (persist)
            persist_token_customization(customization);
    }, 'Token Light Angle', 'lightAngle');
    inputWrapper.find(".token-config-aura-wrapper.light .menu-inner-aura").first().before(lightAngleInput);



    const revealvisionOption = {
        name: "share_vision",
        label: "Share vision",
        type: "toggle",
        options: [
            { value: false, label: "Disabled", description: "Token vision is not shared." },
            { value: true, label: "All Players", description: "Token vision is shared with all players." },
        ],
        defaultValue: false
    };
    let auraRevealVisionEnabled = (targetOptions.share_vision != undefined) ? targetOptions.share_vision : false;
    for(let i=0; i<window.playerUsers.length; i++){
        if(!revealvisionOption.options.some(d => d.value == window.playerUsers[i].userId)){
            let option = {value: window.playerUsers[i].userId, label: window.playerUsers[i].userName, desciption: `Token vision is shared with ${window.playerUsers[i].userName}`};
            revealvisionOption.options.push(option);
        }

    }
    let revealVisionInput = build_dropdown_input(revealvisionOption, auraRevealVisionEnabled, function(name, newValue) {
        customization.setTokenOption(name, newValue);
        persist_token_customization(customization); 
    });



    inputWrapper.find(".token-config-aura-wrapper.light").prepend(revealVisionInput);
    

    inputWrapper.find("h3.token-image-modal-footer-title").after(enabledLightInput);
    if (auraIsLightEnabled) {
        inputWrapper.find(".token-config-aura-wrapper.light").show();
    } else {
        inputWrapper.find(".token-config-aura-wrapper.light").hide();
    }

    let radiusInputs = inputWrapper.find('input.light-radius, input.vision-radius');
    radiusInputs.on('keyup', function(event) {
        let newRadius = event.target.value;
        if (event.key == "Enter" && newRadius !== undefined && newRadius.length > 0) {  
            customization.setTokenOption(`${event.target.name}.feet`, newRadius)
            persist_token_customization(customization);
        }
    });
    radiusInputs.on('focusout', function(event) {
        let newRadius = event.target.value;
        if (newRadius !== undefined && newRadius.length > 0) {
            customization.setTokenOption(`${event.target.name}.feet`, newRadius)
            persist_token_customization(customization);
        }
    });


    if(targetOptions.aura1?.feet == undefined){
        targetOptions.aura1 = {
            feet: '0',
            color: window.TOKEN_SETTINGS?.aura1?.color ? window.TOKEN_SETTINGS?.aura1?.color : 'rgba(255, 255, 100, 0.5)'
        }
    }
    if(targetOptions.aura2?.feet == undefined){
        targetOptions.aura2 = {
            feet: '0',
            color: window.TOKEN_SETTINGS?.aura2?.color ? window.TOKEN_SETTINGS?.aura2?.color : 'rgba(255, 255, 100, 0.5)'
        }
    }


    let uniqueAura1Feet = targetOptions.aura1.feet;
    let uniqueAura2Feet = targetOptions.aura2.feet;
    let uniqueAura1Color = targetOptions.aura1.color;
    let uniqueAura2Color = targetOptions.aura2.color;

    const auraOption = {
        name: "auraVisible",
        label: "Enable Token Auras",
        type: "toggle",
        options: [
            { value: true, label: "Visible", description: "Token Auras are visible." },
            { value: false, label: "Hidden", description: "Token Auras are hidden." }
        ],
        defaultValue: false
    };
    let auraIsEnabled = (targetOptions.auraVisible != undefined) ? targetOptions.auraVisible : false;
    let enabledAuraInput = build_toggle_input( auraOption, auraIsEnabled, function(name, newValue) {
        noisy_log(`${name} setting is now ${newValue}`);
        customization.setTokenOption("auraVisible", newValue);
        persist_token_customization(customization);
        if (newValue) {
            inputWrapper.find(".token-config-aura-wrapper.aura").show();
        } else {
            inputWrapper.find(".token-config-aura-wrapper.aura").hide();
        }
    });
   
    inputWrapper.append(enabledAuraInput);
      let auraInputs = `
        <div class="token-config-aura-wrapper aura">
            <div class="menu-inner-aura">
                <h3 style="margin-bottom:0px;">Inner Aura</h3>
                <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                    <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                    <input class="aura-radius" name="aura1" type="text" value="${uniqueAura1Feet}" style="width: 3rem" />
                </div>
                <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                    <div class="token-image-modal-footer-title">Color</div>
                    <input class="spectrum" name="aura1Color" value="${uniqueAura1Color}" >
                </div>
            </div>
            <div class="menu-outer-aura">
                <h3 style="margin-bottom:0px;">Outer Aura</h3>
                <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                    <div class="token-image-modal-footer-title">Radius (${window.CURRENT_SCENE_DATA.upsq})</div>
                    <input class="aura-radius" name="aura2" type="text" value="${uniqueAura2Feet}" style="width: 3rem" />
                </div>
                <div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
                    <div class="token-image-modal-footer-title">Color</div>
                    <input class="spectrum" name="aura2Color" value="${uniqueAura2Color}" >
                </div>
            </div>
        </div>`;

       inputWrapper.append(auraInputs);


    inputWrapper.find("h3.token-image-modal-footer-title").after(enabledAuraInput);
    if (auraIsEnabled) {
        inputWrapper.find(".token-config-aura-wrapper.aura").show();
    } else {
        inputWrapper.find(".token-config-aura-wrapper.aura").hide();
    }

    let auraRadiusInputs = inputWrapper.find('input.aura-radius');
    auraRadiusInputs.on('keyup', function(event) {
        let newRadius = event.target.value;
        if (event.key == "Enter" && newRadius !== undefined && newRadius.length > 0) {
            customization.setTokenOption(`${event.target.name}.feet`, newRadius)
            persist_token_customization(customization);
        }
    });
    auraRadiusInputs.on('focusout', function(event) {
        let newRadius = event.target.value;
        if (newRadius !== undefined && newRadius.length > 0) {
            customization.setTokenOption(`${event.target.name}.feet`, newRadius)
            persist_token_customization(customization);
        }
    });

    let colorPickers = inputWrapper.find('input.spectrum');
    colorPickers.spectrum({
        type: "color",
        showInput: true,
        showInitial: true,
        containerClassName: 'prevent-sidebar-modal-close',
        clickoutFiresChange: true,
        appendTo: "parent"
    });

    inputWrapper.find("input[name='aura1Color']").spectrum("set", uniqueAura1Color);
    inputWrapper.find("input[name='aura2Color']").spectrum("set", uniqueAura2Color);
    inputWrapper.find("input[name='light1Color']").spectrum("set", uniqueLight1Color);
    inputWrapper.find("input[name='light2Color']").spectrum("set", uniqueLight2Color);
    const colorPickerChange = function(e, tinycolor) {
        let auraName = e.target.name.replace("Color", "");
        let color = `rgba(${tinycolor._r}, ${tinycolor._g}, ${tinycolor._b}, ${tinycolor._a})`;
        noisy_log(auraName, e, tinycolor);
        customization.setTokenOption(`${auraName}.color`, color)
        persist_token_customization(customization);
        
    };
    colorPickers.on('dragstop.spectrum', colorPickerChange);   // update the token as the player messes around with colors
    colorPickers.on('change.spectrum', colorPickerChange); // commit the changes when the user clicks the submit button
    colorPickers.on('hide.spectrum', colorPickerChange);   // the hide event includes the original color so let's change it back when we get it



    // token options override
    let tokenOptionsButton = build_override_token_options_button(sidebarPanel, listItem, placedToken, targetOptions, function(name, value) {
        customization.setTokenOption(name, value);
        const selectedTokenImage = $('.example-token.selected .div-token-image').attr('data-src');
        redraw_token_images_in_modal(sidebarPanel, listItem, placedToken, undefined, selectedTokenImage);
    }, function () {
        let devilsightInput = $("input[name='devilsightColor']").spectrum("get");
        let truesightInput = $("input[name='truesightColor']").spectrum("get");
        let visionInput = $("input[name='visionColor']").spectrum("get");
        let light1Input = $("input[name='light1Color']").spectrum("get");
        let light2Input = $("input[name='light2Color']").spectrum("get");
        customization.setTokenOption('devilsight.color', `rgba(${devilsightInput._r}, ${devilsightInput._g}, ${devilsightInput._b}, ${devilsightInput._a})`);
        customization.setTokenOption('truesight.color', `rgba(${truesightInput._r}, ${truesightInput._g}, ${truesightInput._b}, ${truesightInput._a})`);
        customization.setTokenOption('vision.color', `rgba(${visionInput._r}, ${visionInput._g}, ${visionInput._b}, ${visionInput._a})`);
        customization.setTokenOption(`light1.color`, `rgba(${light1Input._r}, ${light1Input._g}, ${light1Input._b}, ${light1Input._a})`);
        customization.setTokenOption(`light2.color`, `rgba(${light2Input._r}, ${light2Input._g}, ${light2Input._b}, ${light2Input._a})`);
        if(customization.tokenOptions.includeDDB == null)
            delete customization.tokenOptions.includeDDB 
        persist_token_customization(customization);
        redraw_settings_panel_token_examples(customization.tokenOptions);
        const selectedTokenImage = $('.example-token.selected .div-token-image').attr('data-src');
        display_token_configuration_modal(listItem, placedToken, selectedTokenImage, sidebarPanel);

    });

    inputWrapper.append(tokenOptionsButton);
    inputWrapper.append(`<br />`);
}
function rgbaToHex(input) {
    if (typeof input !== 'string') throw new Error('Expected rgba(...) string');
    const str = input.trim();
    if(str.match(/^#/gi))
        return str;
    // Match rgb/rgba with decimals and optional spaces
    const m = str.matchAll(/\(\s*([\d\.]+)\s*,\s*([\d\.]+)\s*,\s*([\d\.]+)\s*(,\s*([\d\.]+)\s*)?\)$/gi)?.next()?.value
    if (!m) throw new Error('Invalid rgb/rgba string');

    const r = Math.min(255, Math.max(0, Math.round(Number(m[1]))));
    const g = Math.min(255, Math.max(0, Math.round(Number(m[2]))));
    const b = Math.min(255, Math.max(0, Math.round(Number(m[3]))));
    const a = m[4] !== undefined ? Math.min(1, Math.max(0, Number(m[5]))) : 1;

    const toHex = (n) => n.toString(16).padStart(2, '0').toUpperCase();

    if (a >= 1) {
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }
    const aByte = Math.round(a * 255);
    return `#${toHex(r)}${toHex(g)}${toHex(b)}${toHex(aByte)}`;
}
/// colorChangeCallback(borderColor, eventType)
function build_token_border_color_input(initialColor, colorChangeCallback) {
    if (typeof colorChangeCallback !== "function") {
        console.warn("build_token_border_color_input was called without a callback function");
        return;
    }
    initialColor = rgbaToHex(initialColor);
    // border color
    let borderColorInput = $(`<input class="border-color-input" type="color" value="${initialColor}"/>`);
    let borderColorWrapper = $(`
        <div class="token-image-modal-url-label-wrapper border-color-wrapper">
            <div class="token-image-modal-footer-title border-color-title">Border Color</div>
        </div>
    `);
    borderColorWrapper.append(borderColorInput);
    let colorPicker = $(borderColorInput);
    colorPicker.spectrum({
        type: "color",
        showInput: true,
        showInitial: true,
        containerClassName: 'prevent-sidebar-modal-close',
        clickoutFiresChange: true,
        color: initialColor,
        appendTo: "parent"
    });
    const borderColorPickerChange = function(event, tinycolor) {
        let borderColor = `rgba(${tinycolor._r}, ${tinycolor._g}, ${tinycolor._b}, ${tinycolor._a})`;
        colorChangeCallback(borderColor, event.type);
    };
    colorPicker.on('dragstop.spectrum', borderColorPickerChange);   // update the token as the player messes around with colors
    colorPicker.on('change.spectrum', borderColorPickerChange); // commit the changes when the user clicks the submit button
    colorPicker.on('hide.spectrum', borderColorPickerChange);   // the hide event includes the original color so let's change it back when we get it

    return borderColorWrapper;
}

function build_override_token_options_button(sidebarPanel, listItem, placedToken, options, updateValue, didChange) {
    let tokenOptionsButton = $(`<button class="sidebar-panel-footer-button" style="margin: 10px 0px 10px 0px;">Override Token Options</button>`);
    tokenOptionsButton.on("click", function (clickEvent) {

        build_and_display_sidebar_flyout(clickEvent.clientY, function (flyout) {
            let options = find_token_options_for_list_item(listItem);
            const selectedTokenImage = $('.example-token.selected .div-token-image').attr('data-src');
            if(selectedTokenImage)
                options = $.extend(true, {}, options, options.alternativeImagesCustomizations[selectedTokenImage]);
            const overrideOptions = listItem.isTypeAoe() ? 
                token_setting_options().filter(option=> availableToAoe.includes(option.name))
                 .map(option => convert_option_to_override_dropdown(option)) 
                : (listItem.type === ItemType.PC || listItem.folderType === ItemType.PC)
                ? token_setting_options().filter(option => !['player_owned'].includes(option.name)).map(option => convert_option_to_override_dropdown(option))
                : token_setting_options().map(option => convert_option_to_override_dropdown(option));

                if(listItem.type ==  ItemType.Folder){

                    overrideOptions.push({
                        name: 'tokenSize',
                        label: 'Token Size',
                        type: 'dropdown',
                        options: [
                            { value: 0.5, label: "Tiny" },
                            { value: 1, label: "Small/Medium" },
                            { value: 2, label: "Large" },
                            { value: 3, label: "Huge" },
                            { value: 4, label: "Gargantuan" }
                        ],
                        defaultValue: 1
                    })
                    overrideOptions.push({
                        name: 'imageSize',
                        label: 'Image Scale',
                        type: 'rangeInput',
                        options: [
                            {
                                min: 0.1,
                                max: 6,
                                step: 0.1
                            }
                        ],
                        defaultValue: 1
                    })
                }

            let optionsContainer = build_sidebar_token_options_flyout(overrideOptions, options, function(name, value) {
                updateValue(name, value);
            }, didChange);
            optionsContainer.prepend(`<div class="sidebar-panel-header-explanation">Every time you place this token on the scene, these settings will be used. Setting the value to "Default" will use the global settings which are found in the settings tab.</div>`);
            flyout.append(optionsContainer);
            position_flyout_left_of(sidebarPanel.container, flyout);
            if(!listItem.isTypeAoe()){
                redraw_settings_panel_token_examples(options);
                decorate_modal_images(sidebarPanel, listItem, placedToken);
            }

        });
    });
    return tokenOptionsButton;
}

/**
 * displays a SidebarPanel modal with the details of the given Builtin token. This is not editable, but shows multiple images, that can be drag and dropped onto the scene
 * @param listItem {SidebarListItem} the builtin item to display a modal for
 * @param placedToken {Token|undefined} undefined if this modal does not represnet a token that is placed on the scene; else the Token object that corresponds to a token that is placed on the scene
 */
function display_builtin_token_details_modal(listItem, placedToken) {
    if (listItem?.isTypeBuiltinToken() || listItem?.isTypeDDBToken()) {
        // close any that are already open just to be safe
        close_sidebar_modal();

        let sidebarPanel = new SidebarPanel("builtin-token-details-modal");
        display_sidebar_modal(sidebarPanel);
        sidebarPanel.updateHeader(listItem.name, "", "When placing tokens, one of these images will be chosen at random. Right-click an image for more options.");

        redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
    } else {
        console.warn("display_builtin_token_details_modal was called with incorrect item type", listItem);
    }
}

function build_token_div_for_sidebar_modal(imageUrl, listItem, placedToken) {
    let options = find_token_options_for_list_item(listItem);
    let parsedImage = parse_img(imageUrl);
    if (placedToken) {
        options = {...placedToken.options};
    }
    if(options.alternativeImagesCustomizations != undefined && options.alternativeImagesCustomizations[parsedImage] != undefined){
        options = $.extend(true, {}, 
            options, 
            options.alternativeImagesCustomizations[parsedImage]
        )
    }

    let tokenDiv = build_alternative_image_for_modal(parsedImage, options, placedToken, listItem);
    if (placedToken?.isMonster()) {
        tokenDiv.attr("data-monster", placedToken.options.monster);
    }
    set_list_item_identifier(tokenDiv, listItem);
    enable_draggable_token_creation(tokenDiv, parsedImage, true);
    return tokenDiv;

}
function includeDDBImages(alternativeImages = [], listItem, options) {
    if (!listItem?.isTypeMonster() || !options) {
        return alternativeImages;
    }

    const includeDDB = options.includeDDB;
    const { largeAvatarUrl: fullImage, avatarUrl: avatarImage } = listItem.monsterData ?? {};
    if(includeDDB)
        alternativeImages = alternativeImages.filter(image => image != fullImage && image != avatarImage);
    const pushUniqueImage = (image) => {
        if (image && !alternativeImages.includes(image)) {
            alternativeImages.push(image);
        }
    };
    listItem.image = avatarImage;
    switch (includeDDB) {
        case "fullAvatarImage":
            pushUniqueImage(fullImage);
            pushUniqueImage(avatarImage);
            break;
        case "fullImage":
            if (fullImage) {
                if (alternativeImages.length === 0) {
                    listItem.image = fullImage;
                } else {
                    pushUniqueImage(fullImage);
                }
            }
            break;
        case "avatarImage":
            if (alternativeImages.length > 0) {
                pushUniqueImage(avatarImage);
            }
            break;
    }
    return alternativeImages;
    
}
/**
 * Clears the body of the given sidebarPanel and adds a new element for every alternative image the listItem has
 * @param sidebarPanel {SidebarPanel} the modal to display objects in
 * @param listItem {SidebarListItem} the list item the modal represents
 * @param placedToken {Token|undefined} undefined if this modal does not represnet a token that is placed on the scene; else the Token object that corresponds to a token that is placed on the scene
 * @param drawInline {boolean} If you need to add elements to the body AFTER all the images have been drawn, then pass true. Otherwise, images will be drawn in their own setTimeout to avoid blocking the UI. If you're adding things to the sidebarPanle.body, you might consider adding them to the footer or between the body and the footer instead.
 */
function redraw_token_images_in_modal(sidebarPanel, listItem, placedToken, drawInline = false, selectedTokenImage) {
    if (sidebarPanel === undefined) {
        console.warn("redraw_token_images_in_modal was called without a sidebarPanel");
        return;
    }
    if (listItem === undefined && placedToken === undefined) {
        console.warn("redraw_token_images_in_modal was called without proper items");
        return;
    }
    let currentlySelectedToken = $('.example-token.selected .div-token-image')?.attr('data-src');
    let modalBody = sidebarPanel.body
    modalBody.empty();
    modalBody.off('click.select').on('click.select', function(e){
        $('.example-token')?.toggleClass('selected', false);
        if($(e.target).closest('.example-token').length > 0){
            $(e.target).closest('.example-token')?.toggleClass('selected', true);
        } 
        let src = $(e.target).closest('.example-token')?.find('.div-token-image')?.attr('data-src');

        display_token_configuration_modal(listItem, placedToken, src, sidebarPanel)
    })
    // clone our images array instead of using a reference so we don't accidentally change the current images for all tokens
    // we also need to parse and compare every image to know if we need to add the placedToken image
    let alternativeImages = [];
    if (placedToken?.options?.alternativeImages) {
        alternativeImages = alternativeImages.concat(placedToken.options.alternativeImages);
    }
    alternativeImages = alternativeImages.concat(alternative_images_for_item(listItem).map(image => parse_img(image)));
    const customization = find_token_customization(listItem.type, listItem.id);
    const defaultImage = customization?.tokenOptions?.defaultImage;
    let placedImg = parse_img(placedToken?.options?.imgsrc);
    if (placedImg.length > 0 && !alternativeImages.includes(placedImg)) {
        // the placedToken image has been changed by the user so put it at the front
        let tokenDiv = build_token_div_for_sidebar_modal(placedImg, listItem, placedToken);
        tokenDiv.attr("data-token-id", placedToken.options.id);
        if((currentlySelectedToken != undefined && placedImg == currentlySelectedToken) || (selectedTokenImage != undefined && placedImg == selectedTokenImage))
            tokenDiv.toggleClass('selected', true);
        if(defaultImage != undefined && defaultImage == placedImg)
            tokenDiv.toggleClass('default-token-image');
        modalBody.append(tokenDiv);
    }


    if (alternativeImages.length === 0 && placedImg !== parse_img(listItem?.image)) {
        // if we don't have any alternative images, show the default image
        if(listItem.type == 'pc'){
            const playerId = getPlayerIDFromSheet(listItem.sheet);
            const pc = find_pc_by_player_id(playerId, false)
            listItem.image = pc.image;
        }
        let tokenDiv = build_token_div_for_sidebar_modal(listItem?.image, listItem, placedToken);
        const image = parse_img(listItem.image);
        if((currentlySelectedToken != undefined && image == currentlySelectedToken) || (selectedTokenImage != undefined && image == selectedTokenImage))
            tokenDiv.toggleClass('selected', true);
        modalBody.append(tokenDiv);
    }
    if (listItem?.type === ItemType.Aoe) {
        const configuredStyles = typeof get_aoe_style_tokens === "function"
            ? Object.keys(get_aoe_style_tokens())
            : [];
        const withoutDefault = [...new Set([
            ...get_available_styles(),
            ...configuredStyles
        ])].filter(aoeStyle => aoeStyle.toLowerCase() !== "default");
        alternativeImages = withoutDefault.map(aoeStyle => {
          return `class=aoe-token-tileable aoe-style-${aoeStyle.toLowerCase()} aoe-shape-${listItem.shape}`
        })
    }
    const exampleImageChunkSize = 14;
    let nextIndex = 0;

    function appendNextBatch() {
        const batch = alternativeImages.slice(nextIndex, nextIndex + exampleImageChunkSize);
        const fragment = document.createDocumentFragment();

        batch.forEach(imageUrl => {
            const tokenDiv = build_token_div_for_sidebar_modal(imageUrl, listItem, placedToken);
            if (listItem?.isTypeAoe()) {
                const styleKey = tokenDiv.attr("data-style");
                const aoeImage = get_aoe_style_token_image(styleKey);
                const aoeImageTarget = tokenDiv.find(".div-token-image");
                if (aoeImage && aoeImageTarget.length > 0) {
                    const isVideo = get_aoe_style_token_video(styleKey);
                    updateTokenSrc(aoeImage, aoeImageTarget, isVideo).then(function() {
                        apply_aoe_style_display(aoeImageTarget, {
                            tiled: isVideo ? undefined : get_aoe_style_token_tiling(styleKey),
                            opacity: get_aoe_style_token_opacity(styleKey),
                            animated: get_aoe_style_token_animation(styleKey)
                        });
                    });
                }
            }
            const image = parse_img(imageUrl);
            if ((currentlySelectedToken && image === currentlySelectedToken) || (selectedTokenImage && image === selectedTokenImage)) {
                tokenDiv.toggleClass('selected', true);
            }
            if (defaultImage && defaultImage === imageUrl) {
                tokenDiv.toggleClass('default-token-image');
            }
            fragment.appendChild(tokenDiv[0]);
        });

        modalBody.append(fragment);
        nextIndex += batch.length;
    }

    const debounceExampleToken = mydebounce(() => {
        if (modalBody.scrollTop() + 300 >=
            modalBody[0].scrollHeight) {
            appendNextBatch();
        }
    }, 50)
    modalBody.off('scroll.exampleToken').on('scroll.exampleToken', debounceExampleToken);
    appendNextBatch();

    if (alternativeImages.length === 0) {
        sidebarPanel.footer.find(".token-image-modal-url-label-add-wrapper > .token-image-modal-url-label-wrapper > .token-image-modal-footer-title").text("Replace The Default Image");
    } else {
        sidebarPanel.footer.find(".token-image-modal-url-label-add-wrapper > .token-image-modal-url-label-wrapper > .token-image-modal-footer-title").text("Add More Custom Images");
    }

}

/**
 * builds an HTML element for the given image
 * @param image {string} the url to display in the image
 * @param options {object} the Token.options or the TokenCustomization.tokenOptions to use when drawing the element
 * @param placedToken {Token} the Token object that as been placed on the scene; else undefined
 * @param isAoe {SidebarListItem|undefined} Whether or not this is for an AoE token
 * @returns {*|jQuery|HTMLElement} the HTML that you can add to a sidebarPanel modal
 */
function build_alternative_image_for_modal(image, options, placedToken, listItem) {
    let mergedOptions = {};
    if (options !== undefined) {
        mergedOptions = $.extend(true, {}, mergedOptions, options);
    }
    if (placedToken !== undefined) {
        mergedOptions = $.extend(true, {}, mergedOptions, placedToken.options);
    }
    if (listItem?.isTypeAoe()) {
        const styleMatch = typeof image === "string" ? image.match(/(?:^|\s)aoe-style-([\w-]+)/i) : undefined;
        const aoeStyle = styleMatch ? styleMatch[1] : listItem.style;
        mergedOptions = $.extend(true, {}, mergedOptions, build_aoe_token_options(aoeStyle, listItem.shape, listItem.size, listItem.name));
    }
    mergedOptions.imgsrc = image;
    let tokenDiv = build_example_token(mergedOptions);
    if (placedToken !== undefined) {
        // the user is changing their token image, allow them to simply click an image
        // we don't want to allow drag and drop from this modal
        tokenDiv.attr("data-token-id", placedToken.options.id);
        tokenDiv.on("click", function() {
            placedToken.options.imgsrc = parse_img(image);
            close_sidebar_modal();
            placedToken.place_sync_persist();
        });
    }
    if (listItem?.isTypeAoe()) {
        tokenDiv.attr("data-img", true);
        const styleMatch = image.match(/(?:^|\s)aoe-style-([\w-]+)/i);
        if (styleMatch) {
            tokenDiv.attr("data-style", styleMatch[1]);
        }
        tokenDiv.attr("data-size", listItem.size);
        tokenDiv.attr("data-shape", listItem.shape);
    }
    tokenDiv.addClass("custom-token-image-item");
    return tokenDiv;
}

/**
 * iterates over all the images in a sidebarPanel modal and udpates them to match the settings of the given listItem.
 * @param sidebarPanel {SidebarPanel} the modal to update
 * @param listItem {SidebarListItem|undefined} the item the modal represents
 * @param placedToken {Token|undefined} the token on the scene
 */
async function decorate_modal_images(sidebarPanel, listItem, placedToken) {
    if (listItem === undefined && placedToken === undefined) {
        console.warn("decorate_modal_images was called without a listItem or a placedToken");
        return;
    }
    const options = find_token_options_for_list_item(listItem);
    let items = sidebarPanel.body.find(".example-token");
    for (let i = 0; i < items.length; i++) {
        let combinedOptions = options;
        let item = $(items[i]);
        let imgsrc = item.find(".div-token-image, .token-image").attr("data-src");
        if(options.alternativeImagesCustomizations != undefined && options.alternativeImagesCustomizations[imgsrc] != undefined){
            combinedOptions = $.extend(true, {}, 
                options,
                options.alternativeImagesCustomizations[imgsrc]
            )
        }
        
        let tokenDiv = build_alternative_image_for_modal(imgsrc, combinedOptions, placedToken, listItem);
        if(item.hasClass('selected'))
            tokenDiv.addClass('selected');
        item.replaceWith(tokenDiv);
        set_list_item_identifier(tokenDiv, listItem);
        enable_draggable_token_creation(tokenDiv, imgsrc);
    }
}

/** writes mytokens and mytokensfolders to localStorage */
function persist_my_tokens() {
    // this hasn't been a thing for a long time so let's clean up old data if it exists
    localStorage.removeItem("MyTokens");
    localStorage.removeItem("MyTokensFolders");
}

function persist_folders_remembered_state(collapsed) {
    if (window.tokenListItems === undefined) return;
    let rememberedFolderState = {};
    if(collapsed != undefined){
        if (collapsed.token === true || collapsed.token === false) {
            window.sceneListFolders.forEach(f => {
                rememberedFolderState[f.id] = f.collapsed;
            });
            window.tokenListItems
                .filter(item => item.isTypeFolder()).forEach(f => {
                    f.collapsed = collapsed.token;
                    rememberedFolderState[f.id] = collapsed.token;
                })
            tokens_rootfolders.forEach(f => {
                f.collapsed = collapsed.token;
                rememberedFolderState[f.id] = collapsed.token;
            });

        }
        if (collapsed.scene === true || collapsed.scene === false) {
            window.sceneListFolders.forEach(f => {
                f.collapsed = collapsed.scene;
                rememberedFolderState[f.id] = collapsed.scene;
            });
            window.tokenListItems
                .filter(item => item.isTypeFolder())
                .concat(tokens_rootfolders).forEach(f => {
                    rememberedFolderState[f.id] = f.collapsed;
                });
        }
    }
    else{
        window.tokenListItems
            .filter(item => item.isTypeFolder())
            .concat(tokens_rootfolders)
            .concat(window.sceneListFolders).forEach(f => {
                rememberedFolderState[f.id] = f.collapsed;
            });
    }
    localStorage.setItem(`FolderRememberedState-${window.gameId}`, JSON.stringify(rememberedFolderState));
}

function update_token_folders_remembered_state() {


    let folderItems = window.tokenListItems.filter(item => item.isTypeFolder())
        
    const state = localStorage.getItem(`FolderRememberedState-${window.gameId}`)
    if (state != null) {
        let rememberedStates = JSON.parse(state);
        if (window.tokenListItems) {
            folderItems.forEach(item => {
                let state = rememberedStates[item.id];
                if (state === true || state === false) {
                    item.collapsed = state;
                }
            });
        
            tokens_rootfolders.forEach(item => {
                let state = rememberedStates[item.id];
                if (state === true || state === false) {
                    item.collapsed = state;
                }
            });
        }
        if (!window.sceneListFolders)
            return
        window.sceneListFolders.forEach(item => {
            let state = rememberedStates[item.id];
            if (state === true || state === false) {
                item.collapsed = state;
            }
        });
    }
}

function fetch_encounter_monsters_if_necessary(clickedRow, clickedItem) {
    if (clickedItem.isTypeEncounter() && clickedRow.find(".folder-item-list").is(":empty") && !clickedItem.activelyFetchingMonsters && clickedItem.encounterId !== undefined) {
        fetch_and_inject_encounter_monsters(clickedRow, clickedItem);
    }
}

function refresh_encounter(clickedRow, clickedItem, callback) {
    if (typeof callback !== 'function') {
        callback = function(){};
    }
    window.EncounterHandler.fetch_encounter(clickedItem.encounterId, function(response) {
        if (response === false) {
            console.warn("Failed to refresh encounter", response);
            callback(false);
        } else {
            clickedItem.name = response.name;
            clickedItem.description = response.flavorText;
            clickedRow.find(".sidebar-list-item-row-details-title").text(response.name);
            clickedRow.find(".sidebar-list-item-row-details-subtitle").text(response.flavorText);
            fetch_and_inject_encounter_monsters(clickedRow, clickedItem, callback);
        }
    });
}

function fetch_and_inject_encounter_monsters(clickedRow, clickedItem, callback) {
    if (typeof callback !== 'function') {
        callback = function(){};
    }
    clickedItem.activelyFetchingMonsters = true;
    clickedRow.find(".sidebar-list-item-row-item").addClass("button-loading");
    window.EncounterHandler.fetch_encounter_monsters(clickedItem.encounterId, async function (response, errorType) {
        clickedItem.activelyFetchingMonsters = false;
        clickedRow.find(".sidebar-list-item-row-item").removeClass("button-loading");
        if (response === false) {
            console.warn("Failed to fetch encounter monsters", errorType);
            callback(false);
        } else {
            let monsterItems = response
                .map(monsterData => SidebarListItem.Monster(monsterData))
                .sort(SidebarListItem.sortComparator);
            encounter_monster_items[clickedItem.encounterId] = monsterItems;
            update_monster_item_cache(monsterItems, function(){
                inject_encounter_monsters();
                callback(true);
            }); // let's cache these so we won't have to fetch them again if the user places them on the scene
            
        }
    });
}

function inject_encounter_monsters() {
    for (const encounterId in encounter_monster_items) {
        let monsterItems = encounter_monster_items[encounterId];
        let encounter = window.EncounterHandler.encounters[encounterId];
        let encounterRow = tokensPanel.body.find(`[data-encounter-id='${encounterId}']`);
        let encounterMonsterList = encounterRow.find(`> .folder-item-list`);
        if (encounter?.groups === undefined || encounter.groups === null || encounterMonsterList.length === 0 || encounterRow.length === 0 || monsterItems === undefined) {
            continue;
        }
        encounterMonsterList.empty();
        encounter.groups.sort((lhs, rhs) => lhs.order - rhs.order).forEach(encounterGroup => {
            let groupDiv = $(`<div class="encounter-monster-group"></div>`);
            encounterMonsterList.append(groupDiv);

            let monsters = encounter.monsters
                .filter(m => m.groupId === encounterGroup.id)
                .sort((lhs, rhs) => lhs.order - rhs.order);

            if (monsters.length > 1) {
                groupDiv.addClass("grouped");
                if (typeof encounterGroup.name == "string" && encounter.name.length > 0) {
                    groupDiv.append(`<div>${encounterGroup.name}</div>`);
                }
            }

            monsters.forEach(shortMonster => {
                let monsterItem = monsterItems.find(item => item.monsterData.id === shortMonster.id);
                monsterItem.folderPath = RootFolder.Encounters.path;
                monsterItem.rootId = RootFolder.Encounters.id;
                monsterItem.parentId = RootFolder.Encounters.id;
                let monsterRow = build_sidebar_list_row(monsterItem);
                enable_draggable_token_creation(monsterRow);
                groupDiv.append(monsterRow);
            });
        });
    }
}

/** A convenience function to be called after any "My Tokens" are updated */
function did_change_mytokens_items() {
    rebuild_token_items_list();
    filter_token_list($('[name="token-search"]').val() ? $('[name="token-search"]').val() : "");
}   

/**
 * creates an iframe that loads a monster stat block for the given item
 * @param listItem {SidebarListItem} the list item representing the monster that you want to display a stat block for
 */
function open_monster_item(listItem, open5e=false) {
    if (should_use_iframes_for_monsters() && !open5e) {
        // in case we need a way to fallback quickly
        open_monster_item_iframe(listItem);
        return;
    }
    if (!listItem.isTypeMonster() && !listItem.isTypeOpen5eMonster()) {
        console.warn("open_monster_item was called with the wrong item type", listItem);
        return;
    }
    let sidebarModal = new SidebarPanel("monster-stat-block", true);
    display_sidebar_modal(sidebarModal);
    try {
        build_and_display_stat_block_with_data(listItem.monsterData, sidebarModal.body, undefined, open5e);
    } catch (error) {
        console.error("open_monster_item failed to build a stat block locally. Attempting to open an iFrame instead", error);
        close_sidebar_modal();
        open_monster_item_iframe(listItem);
    }
}

function open_monster_item_iframe(listItem) {

    if (!listItem.isTypeMonster()) {
        console.warn("open_monster_item_iframe was called with the wrong item type", listItem);
        return;
    }

    let iframe = $(`<iframe id='monster-details-page-iframe'></iframe>`);
    iframe.css({
        "width": "100%",
        "height": "100%",
        "top": "0px",
        "left": "0px",
        "position": "absolute",
        "border": "none",
        "z-index": 10
    });

    tokensPanel.container.append(iframe);

    let rowHtml = find_html_row(listItem, tokensPanel.body);
    noisy_log(listItem.fullPath(), rowHtml);
    rowHtml.addClass("button-loading");
    iframe.on("load", function(event) {
        rowHtml.removeClass("button-loading");
        if (!this.src) {
            // it was just created. no need to do anything until it actually loads something
            return;
        }
        let contents = $(event.target).contents();
        contents.find("head").append(`
			<style>
                #site > footer,
                #site-main > header.main,
                .site-bar,
                .ad-container,
                .homebrew-comments,
                #mega-menu-target {
                    display:none !important;
                }
                #site-main{
                    padding-top:0;
                }
                .more-info.details-more-info
                {
                    padding: 8;
                }
                .mon-stat-block{
                    column-count:1
                }
                button.avtt-roll-button {
                    /* lifted from DDB encounter stat blocks  */
                    color: #b43c35;
                    border: 1px solid #b43c35;
                    border-radius: 4px;
                    background-color: #fff;
                    white-space: nowrap;
                    font-size: 14px;
                    font-weight: 600;
                    font-family: Roboto Condensed,Open Sans,Helvetica,sans-serif;
                    line-height: 18px;
                    letter-spacing: 1px;
                    padding: 1px 4px 0;
                }
			</style>
		`);

        // move the image below the stat block
        let image = contents.find(".detail-content > .image");
        let statBlock = contents.find(".detail-content > .mon-stat-block");
        statBlock.after(image);

        let closeButton = build_close_button();
        contents.find(".page-header__primary > .page-heading").append(closeButton);
        closeButton.css({
            "position": "fixed",
            "top": "10px",
            "right": "10px",
            "box-shadow": "rgb(51 51 51) 0px 0px 60px 0px"
        });
        closeButton.on("click", function () {
            $("#monster-details-page-iframe").remove();
        });

        contents.find(".main.content-container").attr("style", "padding:0!important")
        contents.find("a").attr("target", "_blank");

        scan_creature_pane(contents, listItem.monsterData.name, listItem.monsterData.avatarUrl);
        tokensPanel.remove_sidebar_loading_indicator();
    });

    tokensPanel.display_sidebar_loading_indicator('Loading Fallback Monster Sheet');
    iframe.attr("src", listItem.monsterData.url);
}

/**
 * translates a DDB challenge rating identifier to a human-readable string
 * @param crId {number} the challenge rating identifier to translate
 * @returns {string} a human-readable challenge rating
 */
function convert_challenge_rating_id(crId) {
    if (window.ddbConfigJson?.challengeRatings) {
        const definition = window.ddbConfigJson.challengeRatings.find(cr => cr.id === crId);
        if (typeof definition?.value === "number") {
            switch (definition.value) {
                case 0.125: return "1/8";
                case 0.25: return "1/4";
                case 0.5: return "1/2";
                default: return `${definition.value}`;
            }
        }
    }
    // we couldn't find the official definition, but this basically how it all maps out
    switch (crId) {
        case 0: return "0"; // ???
        case 1: return "0";
        case 2: return "1/8";
        case 3: return "1/4";
        case 4: return "1/2";
        default:
            if (crId > 28) {
                return `${crId - 5}`;
            }
            return `${crId - 4}`;
    }
}



function display_monster_filter_modal() {

    let iframe = $(`<iframe id='monster-filter-iframe'></iframe>`);
    iframe.css({
        "width": "1920px",
        "height": "100%",
        "top": "0px",
        "left": "0px",
        "position": "absolute",
        "border": "none",
        "z-index": -10
    });
    tokensPanel.display_sidebar_loading_indicator("Fetching Filters");
    tokensPanel.container.append(iframe);
    iframe.attr("scrolling", "no");
    iframe.on("load", function(event) {

        if (!this.src) {
            // it was just created. no need to do anything until it actually loads something
            return;
        }

        console.group("observe_filters")
        let mutation_target = $(event.target).contents()[0];
        let mutation_config = { attributes: false, childList: true, characterData: false, subtree: true };
        if(window.filter_observer)
            window.filter_observer.disconnect();
        window.filter_observer = new MutationObserver(function() {
            let filterButton = $(event.target).contents().find(".monster-listing__header button");
            let monsterListing = $(event.target).contents().find(".qa-monster-filters:not('above-loaded')")
            if (filterButton.length > 0 || monsterListing.length>0){
                filter_observer.disconnect();
                const contents = $(event.target).contents();
                contents.find("head").append(
                `<style>
                    .input-select .input-select__dropdown-wrapper {
                        transition: max-height 0.5s ease 0.1s;
                    }
                    .is-open {
                        z-index:10000000 !important;
                    }
                    .monster-filters.qa-monster-filters.monster-listing__sidebar-filters {
                        position: fixed;
                        top: 0;
                        left: 0;
                        right: 0;
                        bottom: 0;
                        z-index: 100000;
                        width: 340px;
                        overflow: auto;
                    }
                </style>`
                );
                contents.find("body").addClass("prevent-sidebar-modal-close");

                contents.find(".monster-listing__header button").click();
                contents.find('.qa-monster-filters').toggleClass('above-loaded', true);
                contents.find(".popup-overlay").css("background", "rgb(235, 241, 245)");
                contents.find(".popup-content").css({
                    "width": "100%",
                    "height": "100%",
                    "max-width": "100%",
                    "max-height": "100%",
                    "margin": 0
                });


              $(`<label class="input-checkbox input-checkbox-label qa-input-checkbox_label qa-monster-filters_accessible-content" title="Only show content I have access to">
                <input class="input-checkbox__input qa-input-checkbox_input" tabindex="0" type="checkbox" ${(localStorage.getItem(`${gameId}-ownedMonsterFilter`) != 'undefined' && $.parseJSON(localStorage.getItem(`${gameId}-ownedMonsterFilter`)) == true) ? 'checked="checked"' : ''}>
                    <div class="input-checkbox__focus-indicator"></div>
                    <svg class="input-checkbox__icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" overflow="visible" focusable="false">
                        <path class="svg-border" d="M5.63636382,2.00000055 C3.62805456,2.00000064 2,3.62805509 2,5.63636419 C2,5.63636419 2,9.87878843 2,18.3636369 C1.9999997,20.3719455 3.62805456,22 5.63636367,22 L18.3636365,22 C20.3719454,22.0000001 22,20.3719455 22,18.3636364 L22,5.63636364 C22,3.62805455 20.3719454,2 18.3636363,2 L5.63636382,2.00000055 Z M19,17.25 C19,18.2164987 18.2164979,19 17.25,19 L6.75000007,19 C5.78350125,19 5,18.2164979 5,17.25 C5,17.25 5,17.25 5,17.25 L5,6.74999977 L5,6.75000003 C4.99999985,5.78350126 5.78350125,5 6.74999999,5 L17.2499999,5 C18.2164986,4.99999996 18.9999998,5.78350126 18.9999998,6.75000003 L19,17.25 Z"></path>
                        <path class="svg-center" d="M10.9545457,13.4909096 L8.00000021,11.2727278 C7.5983384,10.9714815 7.0285184,11.0528842 6.72727294,11.454546 C6.42602658,11.8562078 6.5074293,12.4260278 6.90909113,12.7272733 L11.227273,15.9636369 L17.2363639,8.95454602 C17.562714,8.57296782 17.5179421,7.99908236 17.136364,7.67272782 C16.7547858,7.34637782 16.1809003,7.39114963 15.8545458,7.77272782 L10.9545457,13.4909096 Z"></path>
                    </svg>
                    <span class="input-checkbox__text">Only show monsters I have access to</span>
                </label>`).insertAfter(contents.find(".qa-monster-filters_remember"));
                
                const savedSourceCategories = localStorage.getItem(`${gameId}-sourceCategoryMonsterFilter`) != null ? JSON.parse(localStorage.getItem(`${gameId}-sourceCategoryMonsterFilter`)) : [];
                
                const createDropdownOption = function(name, value){
                    return $(`<li aria-selected="false" class="input-select__dropdown-option" role="option">
                        <label class="input-checkbox input-checkbox-label qa-input-checkbox_label input-select__dropdown-option-input-checkbox">
                            <input class="input-checkbox__input qa-input-checkbox_input" tabindex="0" value="${value}" type="checkbox" ${savedSourceCategories.includes(`${value}`) ? 'checked': ''}>
                            <div class="input-checkbox__focus-indicator"></div>
                            <svg class="input-checkbox__icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" overflow="visible" focusable="false">
                                <path class="svg-border" d="M5.63636382,2.00000055 C3.62805456,2.00000064 2,3.62805509 2,5.63636419 C2,5.63636419 2,9.87878843 2,18.3636369 C1.9999997,20.3719455 3.62805456,22 5.63636367,22 L18.3636365,22 C20.3719454,22.0000001 22,20.3719455 22,18.3636364 L22,5.63636364 C22,3.62805455 20.3719454,2 18.3636363,2 L5.63636382,2.00000055 Z M19,17.25 C19,18.2164987 18.2164979,19 17.25,19 L6.75000007,19 C5.78350125,19 5,18.2164979 5,17.25 C5,17.25 5,17.25 5,17.25 L5,6.74999977 L5,6.75000003 C4.99999985,5.78350126 5.78350125,5 6.74999999,5 L17.2499999,5 C18.2164986,4.99999996 18.9999998,5.78350126 18.9999998,6.75000003 L19,17.25 Z"></path>
                                <path class="svg-center" d="M10.9545457,13.4909096 L8.00000021,11.2727278 C7.5983384,10.9714815 7.0285184,11.0528842 6.72727294,11.454546 C6.42602658,11.8562078 6.5074293,12.4260278 6.90909113,12.7272733 L11.227273,15.9636369 L17.2363639,8.95454602 C17.562714,8.57296782 17.5179421,7.99908236 17.136364,7.67272782 C16.7547858,7.34637782 16.1809003,7.39114963 15.8545458,7.77272782 L10.9545457,13.4909096 Z"></path>
                            </svg>
                            <span class="input-checkbox__text">${name}</span>
                        </label>
                    </li>`)
                }

                const dropdownFilter = $(`<div class="input-select qa-input-select-dropdown qa-monster-filters_source_category input-select--list input-select--multi">
                                            <div aria-haspopup="true" class="input-select__button qa-input-select-dropdown_button" type="button" role="button" tabindex="0">
                                                <div class="input-select__button-text"><span style="flex: 1 1 0%; text-align: start;"><span style="flex: 1 1 0%; text-align: start;">Source Category</span></span></div>
                                                <div class="input-select__button-icon">
                                                    <svg class="" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" overflow="visible">
                                                        <path d="M 0 25 L 50 75 L 100 25" stroke-width="15" fill="none"></path>
                                                    </svg>
                                                </div>
                                            </div>
                                            <input class="input-select__input-cache qa-input-select-dropdown_input-cache" title="Search Source Category Options" type="text" value="">
                                            <div aria-hidden="true" class="input-select__dropdown-wrapper">
                                                <ul class="input-select__dropdown" role="listbox">
                                                   
                                                </ul>
                                            </div>
                                        </div>`);
                const sourceCategories = window.ddbConfigJson.sourceCategories;
                const list = dropdownFilter.find('ul.input-select__dropdown[role="listbox"]')
                for (const category of sourceCategories){
                    if((!category.isEnabledByDefault && category.name != "Subscriber Content") || category.name == "Internal")
                        continue;
                    const option = createDropdownOption(category.name, category.id);
                    list.append(option);
                }
                list.find('li').sort(function(a,b){
                    return $(a).find('.input-checkbox__text').text().localeCompare($(b).find('.input-checkbox__text').text(), "en", { sensitivity: 'base' });
                }).appendTo(list);
                const sourceDropdown = contents.find('.monster-filters>.input-select:nth-of-type(2)');
                sourceDropdown.after(dropdownFilter);

                dropdownFilter.find('.qa-input-select-dropdown_input-cache').off('input.search').on('input.search', function(e) {
                    const query = e.target.value.toLowerCase();
                    const listItems = list.find('li')
                    listItems.filter(function() {
                        const text = $(this).find('.input-checkbox__text').text().toLowerCase();
                        $(this).toggle(text.trim() == '' || text.indexOf(query) > -1);
                    });
                });
                dropdownFilter.off('pointerdown.open').on('pointerdown.open', (e)=>{
                    const target = $(e.target);
                    if(target.closest('.input-select__clear-button').length>0) return;
                    
                    if(target.closest('.input-select__button-icon').length>0){
                        dropdownFilter.toggleClass('is-open');
                    } else{
                        dropdownFilter.addClass('is-open');
                    }
                    const filterBody = contents.find('body');
                    if(dropdownFilter.hasClass('is-open')){
                        
                        filterBody.off('click.closeFilter').on('click.closeFilter', function(e){
                            if($(e.target).closest('.qa-monster-filters_source_category').length>0){
                                return;
                            }
                            dropdownFilter.removeClass('is-open');
                            filterBody.off('click.closeFilter');
                        })
                    } else{
                        filterBody.off('click.closeFilter');
                    }
                   
                })
                const setNumberOfFilterText = function(filter, filterName){
                    const numberOfChecked = filter.find(".input-select__dropdown input:checked").length;
                    
                    filter.find('.input-select__button-text-count').remove();
                    filter.find('.input-select__clear-button').remove();
                    if(numberOfChecked == 0) return;
                    

                    const textCount = $(`<span aria-label="${numberOfChecked} selected" class="input-select__button-text-count">(${numberOfChecked})</span>`)
                    filter.find('.input-select__button-text>span').append(textCount);

                    const clearButton = $(`<button class="input-select__clear-button qa-input-select-dropdown_clear-button" title="Clear ${filterName}" type="button"><svg class="" xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g transform="rotate(-45 50 50)"><rect x="0" y="40" width="100" height="20"></rect></g><g transform="rotate(45 50 50)"><rect x="0" y="40" width="100" height="20"></rect></g></svg></button>`)
                    clearButton.off('pointerdown.clearFilter').on('pointerdown.clearFilter', (e) =>{
                        filter.find(".input-select__dropdown input:checked").prop("checked", false);
                        filter.find('.input-select__button-text-count').remove();
                        filter.find('.input-select__clear-button').remove();
                    })    
                    filter.find('.input-select__button-text').append(clearButton);
                }
                dropdownFilter.off('input.showNumber').on('input.showNumber', 'input[type="checkbox"]', function(){
                    setNumberOfFilterText(dropdownFilter, "Source Category");
                })
                setNumberOfFilterText(dropdownFilter, "Source Category");
                dropdownFilter.off('blur.close').on('blur.close', (e)=>{
                    dropdownFilter.removeClass('is-open');
                })
                let closeButton = build_close_button();
                closeButton.css({
                    "position": "absolute",
                    "top": "10px",
                    "right": "10px",
                    "box-shadow": "rgb(51 51 51) 0px 0px 60px 0px"
                });
                closeButton.on("click", function (clickEvent) {
                    clickEvent.stopPropagation();
                    close_monster_filter_iframe();
                });
                contents.find(".qa-monster-filters").prepend(closeButton);

                tokensPanel.remove_sidebar_loading_indicator();
                iframe.css({ "z-index": 10 });
            }
        });
        window.filter_observer.observe(mutation_target,mutation_config);
        console.groupEnd()
    });
    iframe.attr("src", `https://www.dndbeyond.com/encounter-builder`);

}

function close_monster_filter_iframe() {
    let sidebarMonsterFilter = $("#monster-filter-iframe");
    let ownedFilter = sidebarMonsterFilter.contents().find('.qa-monster-filters_accessible-content input')[0]?.checked 
    const checkedSourceCategories = sidebarMonsterFilter.contents().find('.qa-monster-filters_source_category input[type="checkbox"]:checked').map(function() {
            return $(this).val();
        }).get();
    
   
    if(localStorage.getItem('DDBEB-monster-filters') != null) {
        // the user has the "remember filters" option checked... let's grab our data and move on
        if(ownedFilter != undefined)      
            localStorage.setItem(`${gameId}-ownedMonsterFilter`, ownedFilter);
        if(checkedSourceCategories != undefined)
            localStorage.setItem(`${gameId}-sourceCategoryMonsterFilter`, JSON.stringify(checkedSourceCategories))
   
        read_local_monster_search_filters();
        sidebarMonsterFilter.remove();
        tokensPanel.remove_sidebar_loading_indicator(); // if the user double clicks, we might remove iframe before dismissing the loading indicator
        let textValue = tokensPanel.header.find("input[name='token-search']").val();
        filter_token_list(textValue);
    } else {
        // we need to enable the "remember filters" option, grab our data, then disable the "remember filters" option
        sidebarMonsterFilter.hide(); // don't let them see us messing with the UI
        let rememberButton = $(sidebarMonsterFilter[0].contentDocument.body).find(".qa-monster-filters_remember");
        rememberButton.click();
        setTimeout(function() { // make sure we let the "remember filter" click propagate before we harvest that data
            read_local_monster_search_filters();
            localStorage.removeItem(`${gameId}-ownedMonsterFilter`);
            localStorage.removeItem(`${gameId}-sourceCategoryMonsterFilter`)
            window.ownedMonstersOnly = ownedFilter; 
            window.sourceCategoryMonsterFilter = checkedSourceCategories?.length>0 ? checkedSourceCategories : [];
            rememberButton.click();
            sidebarMonsterFilter.remove();
            tokensPanel.remove_sidebar_loading_indicator(); // if the user double clicks, we might remove iframe before dismissing the loading indicator
            let textValue = tokensPanel.header.find("input[name='token-search']").val();
            filter_token_list(textValue);
        });

    }
}

function read_local_monster_search_filters() {
    if(localStorage.getItem('DDBEB-monster-filters') != null){
        monster_search_filters = $.parseJSON(localStorage.getItem('DDBEB-monster-filters'))    
        if(localStorage.getItem(`${gameId}-ownedMonsterFilter`) != 'undefined' && $.parseJSON(localStorage.getItem(`${gameId}-ownedMonsterFilter`)) != null)
            window.ownedMonstersOnly = $.parseJSON(localStorage.getItem(`${gameId}-ownedMonsterFilter`));
        if(localStorage.getItem(`${gameId}-sourceCategoryMonsterFilter`) != 'undefined' && JSON.parse(localStorage.getItem(`${gameId}-sourceCategoryMonsterFilter`)) != null)
            window.sourceCategoryMonsterFilter = JSON.parse(localStorage.getItem(`${gameId}-sourceCategoryMonsterFilter`));
    } else {
        monster_search_filters = {};
    }

    if (Object.keys(monster_search_filters).length > 0) {
        $(".monster-filter-button").css("color", "#1b9af0");
    } else {
        $(".monster-filter-button").css("color", "#838383");
    }
    noisy_log("monster_search_filters", monster_search_filters);
}

/** @returns {string} the query params to use when searching for monsters via the DDB API */
function monster_search_filter_query_param() {
    let queryParams = []; // a list of strings in the format `key=value`
    for (let filterKey in monster_search_filters) {
        let filterValue = monster_search_filters[filterKey];
        if (Array.isArray(filterValue)) {
            for (let i = 0; i < filterValue.length; i++) {
                let currentValue = filterValue[i];
                queryParams.push(`${filterKey}=${currentValue}`);
            }
        } else {
            queryParams.push(`${filterKey}=${filterValue}`);
        }
    }
    return queryParams.join("&");
}

function register_custom_token_image_context_menu() {
    $.contextMenu({
        selector: ".custom-token-image-item, #token-change-image-modal .example-token",
        build: function(element, e) {
            let items = {};
            let itemToPlace = find_sidebar_list_item(element)
            let tokenChangeImage = element.parents().find('#token-change-image-modal').length>0;
            if (!element.hasClass("change-token-image-item") && !tokenChangeImage) {
                const rootId = RootFolder.allValues().find(d => itemToPlace.folderPath.includes(d.path) && d.name !='')?.id;
                const tokenCustomization = find_or_create_token_customization(itemToPlace.type, itemToPlace.id, itemToPlace.parentId, rootId);
                const defaultImage = tokenCustomization?.tokenOptions?.defaultImage;
                const imgSrc = element.find(".token-image").attr("data-src");
                items.place = {
                    name: "Place Token",
                    callback: function (itemKey, opt, originalEvent) {
                        let specificImage = undefined;
                        if (imgSrc !== undefined && imgSrc.length > 0) {
                            specificImage = imgSrc;
                        }
                        create_and_place_token(itemToPlace, false, specificImage);
                    }
                };
                items.placeHidden = {
                    name: "Place Hidden Token",
                    callback: function (itemKey, opt, originalEvent) {
                        let specificImage = undefined;
                        if (imgSrc !== undefined && imgSrc.length > 0) {
                            specificImage = imgSrc;
                        }
                        create_and_place_token(itemToPlace, true, specificImage);
                    }
                };
                
                const alternativeImages = alternative_images_for_item(itemToPlace);
                if(alternativeImages?.length>1){
                    items.setAsDefault = {
                        name: defaultImage == imgSrc ? "Disable Default Image" : "Set as Default Image",
                        callback: function (itemKey, opt, originalEvent) {
                            let specificImage = undefined;
                            const currentDefault = $('.default-token-image');
                            currentDefault.addClass('removeTransition');
                            currentDefault.removeClass('default-token-image');
                            if (defaultImage != imgSrc && imgSrc !== undefined && imgSrc.length > 0) {
                                tokenCustomization.tokenOptions.defaultImage = imgSrc;
                                opt.$trigger.addClass('default-token-image');
                            } else{
                                delete tokenCustomization.tokenOptions.defaultImage
                            }
                            setTimeout(function(){
                                currentDefault.removeClass('removeTransition');
                            }, 200)
                            const row = build_sidebar_list_row(itemToPlace);
                            enable_draggable_token_creation(row);                  
                            $(`.sidebar-list-item-row[id="${itemToPlace.id}"]`).replaceWith(row);
                            persist_token_customization(tokenCustomization);
                        }
                    };
                }
            }
            items.copy = {
                name: "Copy Url",
                callback: function (itemKey, opt, e) {          
                    let selectedItem = $(opt.$trigger[0]);
                    let imgSrc = selectedItem.find(".token-image").attr("data-src");
                    if(tokenChangeImage){
                        imgSrc = selectedItem.attr("data-src");
                    }
                    copy_to_clipboard(imgSrc); 
                }
            };
            items.sendToGamelog = {
                name: "Send to Gamelog",
                callback: function (itemKey, opt, e) {
                    let imgHtml = $(opt.$trigger[0]).find('.token-image').clone()
                    if(imgHtml.length == 0 && $(opt.$trigger[0]).hasClass('example-token')){
                        imgHtml = $(opt.$trigger[0]).clone()
                    }
                    imgHtml.removeAttr('style class');
                    imgHtml.addClass('magnify');                         
                    imgHtml.attr('href', imgHtml.attr('src'));
                    imgHtml = imgHtml[0].outerHTML;
                    imgHtml = imgHtml.replace('disableremoteplayback', 'disableremoteplayback autoplay loop').replace('div', 'img');
                    let msgdata = {
                        player: window.PLAYER_NAME,
                        img: window.PLAYER_IMG, 
                        text: imgHtml,
                    };
                    window.MB.inject_chat(msgdata)
                }
            };
            if (!$('.token-image-modal-url-label-add-wrapper .token-image-modal-footer-title').text().includes('Replace') && !element.hasClass("change-token-image-item") && itemToPlace?.type !== 'builtinToken' && itemToPlace?.type !== 'ddbToken') {
                items.border = "---";
                items.remove = {
                    name: "Remove",
                    callback: async function (itemKey, opt, originalEvent) {
                        let selectedItem = $(opt.$trigger[0]);
                        let imgSrc = selectedItem.find(".token-image").attr("data-src");
                        if (tokenChangeImage) {
                            imgSrc = selectedItem.attr("data-src");
                        }


                        // if they are removing the image that is set on a token, ask them if they really want to remove it
                        let placedTokenId = selectedItem.attr("data-token-id") || selectedItem.attr("data-id") || selectedItem.attr("id");
                        let placedToken = window.TOKEN_OBJECTS[placedTokenId];

                        window.CURRENTLY_SELECTED_TOKENS.push(placedTokenId);
                        allTokenIds = [...new Set(window.CURRENTLY_SELECTED_TOKENS)];

                        if(placedToken !== undefined){
                            for(id of allTokenIds){
                                const token = window.TOKEN_OBJECTS[id];
                                if(!token || token.isAoe())
                                    continue;
                                token.removeAlternativeImage(imgSrc);

                            }
                        }
                        if (placedToken !== undefined && placedToken.options.imgsrc === imgSrc) {
                            let continueRemoving = confirm("This image is set on the token. Removing it will remove the image on the token as well. Are you sure you want to remove this image?")
                            if (!continueRemoving) {
                                return;
                            }
                            for (id of allTokenIds) {
                                const token = window.TOKEN_OBJECTS[id];
                                if (!token || token.isAoe())
                                    continue;
                                token.options.imgsrc = "";
                                token.place_sync_persist();
                            }
                            
                        }
                        const persistListItem = async function(listItem){
                            if(!listItem)
                                return;
                            if ((listItem?.isTypeMyToken() || listItem?.isTypeMonster() || listItem?.isTypePC() || listItem?.isTypeOpen5eMonster())) {
                                let customization = find_token_customization(listItem.type, listItem.id);
                                if (!customization) {
                                    showError("register_custom_token_image_context_menu Remove failed to find a token customization object matching listItem: ", listItem);
                                    return;
                                }
                                await customization.removeAlternativeImage(imgSrc);
                                persist_token_customization(customization, function () {
                                    let listingImage = (customization.tokenOptions?.alternativeImages && customization.tokenOptions?.alternativeImages[0] != undefined) ? customization.tokenOptions?.alternativeImages[0] : listItem.image;
                                    if (listingImage.startsWith('above-bucket-not-a-url')) {
                                        getAvttStorageUrl(avttTokensApplyThumbnailPrefix(listingImage), true).then((url) => {
                                            $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).attr('src', url);
                                        })
                                    }
                                    else {
                                        $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).attr('src', listingImage);
                                    }


                                });
                            } 

                        }
                        
                        for(id of allTokenIds){
                            const token = window.TOKEN_OBJECTS[id];
                            if (!token || token.isAoe())
                                continue;
                            let listItem = list_item_from_token(token);
                            persistListItem(listItem);  
                        }
                        const listItem = find_sidebar_list_item(opt.$trigger)
                        persistListItem(listItem);
                        if (!tokenChangeImage)
                            redraw_token_images_in_modal(window.current_sidebar_modal, listItem);


                        selectedItem.remove();
                    }
                };  
            }
            return { items: items };
        }
    });
}

function build_remove_all_images_button(sidebarPanel, listItem, placedToken) {
    // add a "remove all" button between the body and the footer
    let removeAllButton = $(`<button class="token-image-modal-remove-all-button" title="Reset this token back to the default image.">Remove All Custom Images</button>`);
    removeAllButton.on("click", function(event) {
        let tokenName = listItem !== undefined ? listItem.name : placedToken.options.name
        let customization;
        if (listItem !== undefined) {
            customization = find_token_customization(listItem.type, listItem.id);
        }
        if (customization === undefined && placedToken !== undefined) {
            if (placedToken.isMonster()) {
                customization = find_token_customization(ItemType.Monster, placedToken.options.id);
            } else if (placedToken.isPlayer()) {
                customization = find_token_customization(ItemType.PC, placedToken.options.id);
            } else {
                customization = find_token_customization(ItemType.MyToken, placedToken.options.id);
            }
        }
        if (!customization) {
            showError("build_remove_all_images_button failed to find token customization for listItem:", listItem, ", placedToken:", placedToken);
            return;
        }
        if (window.confirm(`Are you sure you want to remove all custom images for ${tokenName}?\nThis will reset the token images back to the default`)) {
            customization.removeAllAlternativeImages();
            persist_token_customization(customization);
            let listingImage = (customization.tokenOptions?.alternativeImages && customization.tokenOptions?.alternativeImages[0] != undefined) ? customization.tokenOptions?.alternativeImages[0] : listItem.image;     
           
            let fileExtention = listingImage.split('.')[listingImage.split('.').length-1];

            let rowImage;
            let alt = $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).attr('alt')
            let video = false;
            if(customization?.tokenOptions?.videoToken == true || (['.mp4', '.webm', '.m4v'].some(d => listingImage.includes(d)))){
                rowImage = $(`<video disableRemotePlayback muted loading='lazy' data-src='${listingImage}' class='token-image video-listing' alt='${alt}'>`);
                video = true;
            } 
            else{
                rowImage = $(`<img loading='lazy' data-src='${listingImage}' class='token-image' alt='${alt}'>`);
            }      
            $(`.sidebar-list-item-row[id='${listItem.id}'] .token-image`).replaceWith(rowImage);

            updateTokenSrc(listingImage, rowImage, video);
            redraw_token_images_in_modal(sidebarPanel, listItem, placedToken);
            $(event.currentTarget).hide();
        }
    });
    return removeAllButton;
}

function find_token_options_for_list_item(listItem) {
    if (!listItem) return {};
    let rootId = RootFolder.allValues().find(d => listItem.folderPath.includes(d.path) && d.name !='')?.id;
    if (listItem.isTypeBuiltinToken() || listItem.isTypeDDBToken()) {
        return {...listItem.tokenOptions, ...find_or_create_token_customization(listItem.type, listItem.id, listItem.parentId, rootId)?.allCombinedOptions()};
    } else {
        return find_or_create_token_customization(listItem.type, listItem.id, listItem.parentId, rootId)?.allCombinedOptions() || {};
    }
}
function duplicate_my_token(listItem, skipDidChange=true){
    if (!listItem) return {};
    let foundOptions = $.extend(true, {}, find_token_options_for_list_item(listItem));
    if(foundOptions.image){
        foundOptions.imgsrc = foundOptions.image;
        delete foundOptions.image;
    }
    delete foundOptions.id;
    const folder = listItem.isTypeMyToken() ? find_sidebar_list_item_from_path(listItem.folderPath) : find_sidebar_list_item_from_path(RootFolder.MyTokens.path)
    if(window.JOURNAL.notes[listItem.id] != undefined){
        create_token_inside(folder, undefined, undefined, undefined, foundOptions, window.JOURNAL.notes[listItem.id].text, skipDidChange);
    }
    else{
        create_token_inside(folder, undefined, undefined, undefined, foundOptions, undefined, skipDidChange);
    }
}
function create_token_copy_inside(listItem, open5e = false){
    if (!listItem) return {};

    // set up whatever you need to. We'll override a few things after
    let foundOptions = find_token_options_for_list_item(listItem);
    let options = {...foundOptions}; // we may need to put this in specific places within the switch statement below
  
    options.name = listItem.name;
    
    let tokenSizeSetting;
    let tokenSize;

    tokenSizeSetting = options.tokenSize;
    tokenSize = parseInt(tokenSizeSetting);
    if (tokenSizeSetting === undefined || typeof tokenSizeSetting !== 'number') {
        options.sizeId = listItem.monsterData.sizeId;
        // TODO: handle custom sizes
    }
    
    let vision = {
        darkvision: 0,
        devilsight: 0,
        truesight: 0
    }
    if(window.monsterListItems){
        let monsterSidebarListItem = open5e ? window.open5eListItems.filter((d) => listItem.id == d.id)[0] : window.monsterListItems.filter((d) => listItem.id == d.id)[0]; 
        if(!monsterSidebarListItem){
            for(let i in encounter_monster_items){
                if(encounter_monster_items[i].some((d) => options.monster == d.id)){
                    monsterSidebarListItem = encounter_monster_items[i].filter((d) => listItem.id == d.id)[0]
                    break;
                }
            }
        }
           
        if(monsterSidebarListItem){
            if(monsterSidebarListItem.monsterData.senses.length > 0){
                vision = get_monster_senses(monsterSidebarListItem.monsterData.senses, vision);
            }
        }
    } 
    options.vision = {
        feet: foundOptions.vision?.feet == undefined ? vision.darkvision.toString() : foundOptions.vision.feet,
        color: (window.TOKEN_SETTINGS?.vision?.color) ? window.TOKEN_SETTINGS.vision.color : 'rgba(142, 142, 142, 1)'
    }
    options.truesight = {
        feet: foundOptions.truesight?.feet == undefined ? vision.truesight.toString() : foundOptions.truesight.feet,
        color: (window.TOKEN_SETTINGS?.truesight?.color) ? window.TOKEN_SETTINGS.truesight.color : 'rgba(142, 142, 142, 1)'
    }
    options.devilsight = {
        feet: foundOptions.devilsight?.feet == undefined ? vision.devilsight.toString() : foundOptions.devilsight.feet,
        color: (window.TOKEN_SETTINGS?.devilsight?.color) ? window.TOKEN_SETTINGS.devilsight.color : 'rgba(142, 142, 142, 1)'
    }
    
    options.monster = 'customStat'
    
    if(foundOptions.color != undefined){
        options.color = foundOptions.color;
    }

    options.imgsrc = random_image_for_item(listItem);


    delete options.undefined;
    delete options[""];
    const statBlock = build_stat_block_for_copy(listItem, options, open5e)

    
}

function display_change_image_modal(placedToken) {
    if (placedToken === undefined) {
        console.warn("Attempted to call display_change_image_modal without a token");
        return;
    }

    close_sidebar_modal();
    let sidebarPanel = new SidebarPanel("token-change-image-modal");
    display_sidebar_modal(sidebarPanel);

    /// update the modal header
    sidebarPanel.updateHeader(placedToken.options.name, "Token Images", "Click an image below to update your token or enter a new image URL at the bottom.");
    let allTokenIds = [placedToken.options.id]
   
    if (window.CURRENTLY_SELECTED_TOKENS.includes(placedToken.options.id)){
        window.CURRENTLY_SELECTED_TOKENS.push(placedToken.options.id);
        allTokenIds = [...new Set(window.CURRENTLY_SELECTED_TOKENS)]
    }
    
    /// draw tokens in the body
    for (id of allTokenIds){
        const token = window.TOKEN_OBJECTS[id];
        if(!token || token.isAoe())
            continue;
        let listItem = list_item_from_token(token);
        let alternativeImages = token.options.imgsrc != '' ? [token.options.imgsrc] : [];
        if (token.options.alternativeImages) {
            alternativeImages = alternativeImages.concat(token.options.alternativeImages);
        }
        if (listItem?.alternativeImages) {
            alternativeImages = alternativeImages.concat(listItem.alternativeImages);
        }
        if (listItem != undefined){
            let customization = find_token_customization(listItem.type, listItem.id);
            if (customization) {
                alternativeImages = alternativeImages.concat(customization.alternativeImages());
            }
        }
        alternativeImages = [...new Set(alternativeImages)]; // clear out any duplicates
        noisy_log("display_change_image_modal", alternativeImages);
        alternativeImages.forEach(imgUrl => {
            if (!imgUrl || sidebarPanel.body.find(`.example-token[data-src='${imgUrl}']`).length>0)
                return;
            let html;
            let video = false;
            if(token?.options.videoToken == true || (['.mp4', '.webm', '.m4v'].some(d => imgUrl.includes(d)))){
                html = $(`<video disableRemotePlayback muted autoplay='false' data-src='${imgUrl}'  class="example-token" data-token-id='${token?.options.id}' alt="alternative image" />`);  
                video = true;   
            } else{
                html = $(`<img class="example-token" data-src='${imgUrl}' data-token-id='${token?.options.id}' alt="alternative image" />`);
            }
            updateImgSrc(imgUrl, html, video);
            // the user is changing their token image, allow them to simply click an image
            // we don't want to allow drag and drop from this modal
            html.on("click", function (imgClickEvent) {

                const imgSrc = parse_img(imgUrl);
                const tokenMultiplierAdjustment = (!window.CURRENT_SCENE_DATA.scaleAdjustment) ? 1 : (window.CURRENT_SCENE_DATA.scaleAdjustment.x > window.CURRENT_SCENE_DATA.scaleAdjustment.y) ? window.CURRENT_SCENE_DATA.scaleAdjustment.x : window.CURRENT_SCENE_DATA.scaleAdjustment.y;
                const hpps = window.CURRENT_SCENE_DATA.hpps * tokenMultiplierAdjustment;
                for (id of allTokenIds) {

                    const token = window.TOKEN_OBJECTS[id];
                    if(token?.isAoe())
                        continue;
                    if(token){
                        
                        if (token.options.alternativeImagesCustomizations != undefined) {
                            token.options = $.extend(true, {}, 
                                token.options,
                                token.options.alternativeImagesCustomizations[imgSrc],
                            );
                            const newSize = token.options.tokenSize 
                                                ? token.options.tokenSize * hpps 
                                                : token.options.size ?? hpps ;
                            token.size(newSize);
                        }
                        token.options.imgsrc = imgSrc; 

                        token.place_sync_persist();
                    }


                    const allToken = window.all_token_objects[id];
                    
                    if (allToken && !allToken.isAoe()) {
                        allToken.options = {
                            ...token.options
                        }
                    }
                }

                close_sidebar_modal();
            });
            sidebarPanel.body.append(html);
        });

    }

    // this will be called when the user enters a new url
    const add_token_customization_image = function(imageUrl) {
        if(imageUrl.startsWith("data:")){
            alert("You cannot use urls starting with data:");
            return;
        }
        for (id of allTokenIds){
            const token = window.TOKEN_OBJECTS[id];
            if(!token || token.isAoe())
                continue;
            if (!token.options.alternativeImages) {
                token.options.alternativeImages = [];
            }
            if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
            }
            token.options.imgsrc = parse_img(imageUrl);
            if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
            }

            token.place_sync_persist();
        }
       


        close_sidebar_modal();
    };
   
    let imageUrlInput = sidebarPanel.build_image_url_input("Use a different image", add_token_customization_image);
    sidebarPanel.inputWrapper.append(imageUrlInput);
    //dropbox button
    const dropboxOptions = dropBoxOptions(function(links){
        for (let i = 0; i < links.length; i++) {
            for (id of allTokenIds) {
                const token = window.TOKEN_OBJECTS[id];
                if (!token || token.isAoe())
                    continue;
                if (!token.options.alternativeImages) {
                    token.options.alternativeImages = [];
                }
                if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                    token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
                }
                token.options.imgsrc = parse_img(links[i].link);
                if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                    token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
                }

                token.place_sync_persist();
            }
        }
        close_sidebar_modal();   
    }, true);
    const dropboxButton = createCustomDropboxChooser('', dropboxOptions);
    dropboxButton.toggleClass('token-row-button', true);

    const oneDriveButton = createCustomOnedriveChooser('', function(links){
        for (let i = 0; i < links.length; i++) {
            for (id of allTokenIds) {
                const token = window.TOKEN_OBJECTS[id];
                if (!token || token.isAoe())
                    continue;
                if (!token.options.alternativeImages) {
                    token.options.alternativeImages = [];
                }
                if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                    token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
                }
                token.options.imgsrc = parse_img(links[i].link);
                if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                    token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
                }

                token.place_sync_persist();
            }
        }
        close_sidebar_modal();   
    }, 'multiple')


    oneDriveButton.toggleClass('token-row-button', true);

    const avttButton = createCustomAvttChooser('', function (links) {
        for (let i = 0; i < links.length; i++) {  
            for (id of allTokenIds) {
                const token = window.TOKEN_OBJECTS[id];
                if (!token || token.isAoe())
                    continue;
                if (!token.options.alternativeImages) {
                    token.options.alternativeImages = [];
                }
                if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                    token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
                }
                token.options.imgsrc = parse_img(links[i].link);
                if (!token.options.alternativeImages.includes(token.options.imgsrc)) {
                    token.options.alternativeImages = token.options.alternativeImages.concat([token.options.imgsrc])
                }

                token.place_sync_persist();
            }
        }
        close_sidebar_modal();

    }, [avttFilePickerTypes.VIDEO, avttFilePickerTypes.IMAGE]);

    avttButton.toggleClass('token-row-button', true);
    
    sidebarPanel.inputWrapper.append(dropboxButton, avttButton, oneDriveButton);

   

    let inputWrapper = sidebarPanel.inputWrapper;
    sidebarPanel.footer.find(`.token-image-modal-add-button`).remove();
    // allow them to use the new url for the placed token without saving the url for all future tokens
    let onlyForThisTokenButton = $(`<button class="sidebar-panel-footer-button" title="This url will be used for selected tokens only. New tokens will continue to use the images shown above.">Set for selected tokens</button>`);
    onlyForThisTokenButton.on("click", function(event) {
        let imageUrl = $(`input[name='addCustomImage']`)[0].value;
        if (imageUrl !== undefined && imageUrl.length > 0) {
            add_token_customization_image(imageUrl);
        }
    });
    inputWrapper.append(onlyForThisTokenButton);

    inputWrapper.append($(`<div class="sidebar-panel-header-explanation" style="padding:4px;">You can preset alternative images by clicking the cogwheel in the token panel and adding them there.</div>`));
}

const fetch_and_cache_scene_monster_items = mydebounce( () => {
    noisy_log("fetch_and_cache_scene_monster_items");
    let monsterIds = [];
    let open5emonsterIds = []
    for (let id in window.TOKEN_OBJECTS) {
        let token = window.TOKEN_OBJECTS[id];
        if (token.isMonster()) {
            if(token.options.monster == 'open5e'){
                let alreadyCached = cached_open5e_items[token.options.stat];
                if (alreadyCached === undefined && token.options.monster != 'customStat') {
                    // we only want monsters that we haven't already cached. no need to keep fetching the same things
                    open5emonsterIds.push(token.options.stat);
                }
            }
            else{
                let alreadyCached = cached_monster_items[token.options.monster];
                if (alreadyCached === undefined && token.options.monster != 'customStat') {
                    // we only want monsters that we haven't already cached. no need to keep fetching the same things
                    monsterIds.push(token.options.monster);
                }
            }
           
        }
    }
    if (monsterIds.length === 0 && open5emonsterIds === 0) {
        noisy_log("fetch_and_cache_scene_monster_items no monsters to fetch");
        return;
    }
    noisy_log("fetch_and_cache_scene_monster_items calling fetch_monsters with ids: ", monsterIds);
    fetch_monsters(monsterIds, async function (response) {
        if (response !== false) {
            update_monster_item_cache(response.map(m => SidebarListItem.Monster(m)));
        }
    });
});

const fetch_and_cache_monsters = mydebounce( (monsterIds, callback=()=>{}, open5e) => {
    if(monsterIds.length === 0) {
        noisy_log("fetch_and_cache_monsters no monsters to fetch");
        callback();
        return;
    }
    if(open5e){
        const cachedIds = Object.keys(cached_open5e_items);
        const monstersToFetch = monsterIds.filter(id => !cachedIds.includes(id) && id != 'customStat');
        fetch_monsters(monstersToFetch, function (response) {
            if (response !== false) {
                update_open5e_item_cache(response.map(m => SidebarListItem.open5eMonster(m)), function(){callback(open5e)});
            }
        }, open5e);
    }   
    else{
        const cachedIds = Object.keys(cached_monster_items);
        const monstersToFetch = monsterIds.filter(id => !cachedIds.includes(id) && id != 'customStat');
        fetch_monsters(monstersToFetch, function (response) {
            if (response !== false) {
                update_monster_item_cache(response.map(m => SidebarListItem.Monster(m)), function(){callback()});
            }
        });
    }
    
});

function update_monster_item_cache(newItems, callback=()=>{}) {
   
   const promise = new Promise((resolve, reject) =>{
        newItems.forEach(async (item, index, array) => {
            cached_monster_items[item.monsterData.id] = item 
            if(index === array.length-1) {
              resolve();
            }
        });
    });

    promise.then(function(){callback()});
}
function update_open5e_item_cache(newItems, callback=()=>{}) {
   
   const promise = new Promise((resolve, reject) =>{
        newItems.forEach(async (item, index, array) => {
            cached_open5e_items[item.monsterData.key] = item
            if(index === array.length-1) {
              resolve();
            }
        });
    });

    promise.then(function(){callback()});
}
function convert_open5e_monsterData(monsterData){
        monsterData.isHomebrew = true;
        monsterData.open5e = true;
        monsterData.stats = [
        {
            "statId": 1,
            "name": null,
            "value": monsterData.ability_scores?.strength
        },
        {
            "statId": 2,
            "name": null,
            "value": monsterData.ability_scores?.dexterity
        },
        {
            "statId": 3,
            "name": null,
            "value": monsterData.ability_scores?.constitution
        },
        {
            "statId": 4,
            "name": null,
            "value": monsterData.ability_scores?.intelligence
        },
        {
            "statId": 5,
            "name": null,
            "value": monsterData.ability_scores?.wisdom
        },
        {
            "statId": 6,
            "name": null,
            "value": monsterData.ability_scores?.charisma
        }];

        monsterData.passivePerception = monsterData.passive_perception || monsterData.skill_bonuses_all?.perception + 10;
        
        const convertOpen5eEntry = (entry) => {
          return entry.map(action => {
                let desc = ``
                if(action.desc == undefined && action.description != undefined){
                    action.desc = action.description;
                }else if(action.desc == undefined){
                    action.desc ='';
                }
                if(action.name.includes('Spellcasting')){
                    actionDesc = action.desc.replaceAll(/_([^_]+)_/g, '$1').replaceAll(/(-\s+)?\*\*([^*]+)\*\*/g, '$2 ').replaceAll(/At Will|Cantrips|[0-9]+[A-Za-z][A-Za-z]-level|[0-9]+[A-Za-z][A-Za-z]\slevel|\d+\/Day/gi, '<br><br>$&');
                    desc = `<p><em><strong>${action.name}.</strong></em> ${actionDesc}</p>`;
                }
                else{
                    desc = `<p><em><strong>${action.name}.</strong></em> ${action.desc.replace(/\n/g, `<br />`).replaceAll(/_([^_]+)_/g, '<em>$1</em>').replaceAll(/(-\s+)?\*\*([^*]+)\*\*/g, '<strong>$2</strong>')}</p>`
                }
                desc = desc.replace(/\d\dd\d\d\s[+-]\s\d|\d\dd\d\s[+-]\s\d|\dd\d\d\s[+-]\s\d|\dd\d\s[+-]\s\d|\d\dd\d\d|\d\dd\d|\dd\d\d|\dd\d/g, `<span data-dicenotation='$&' data-rolltype='damage' data-rollaction='damage'>$&</span>`);
                desc = desc.replace(/\s[+-]\d\d\s|\s[+-]\d\s/g, `<span data-dicenotation='1d20$&' data-rollaction='attack'>$&</span> `);
                desc = desc.replace(`(<span`, `<span`).replace(`span>)`, `span>`);
                return desc;
            }).join(""); 
        };


        if(monsterData.traits?.length>0){
            monsterData.specialTraitsDescription = convertOpen5eEntry(monsterData.traits);
        }
        
        if(monsterData.actions?.length>0){
            const actions = monsterData.actions.filter(action => action.action_type == "ACTION");
            const reactions = monsterData.actions.filter(action => action.action_type == "REACTION");
            const bonusActions = monsterData.actions.filter(action => action.action_type == "BONUS_ACTION");
            const legendaryActions = monsterData.actions.filter(action => action.action_type == "LEGENDARY_ACTION");
            monsterData.actionsDescription = convertOpen5eEntry(actions);
            monsterData.reactionsDescription = convertOpen5eEntry(reactions);
            monsterData.bonusActionsDescription = convertOpen5eEntry(bonusActions);
            monsterData.legendaryActionsDescription = convertOpen5eEntry(legendaryActions);
        }

        let convertedSkills = [];
        Object.entries(monsterData.skill_bonuses).forEach(([key, value]) => {  
            if(key == "athletics"){
                convertedSkills.push({skillId: 2, value: value, additionalBonus: null})
            }
            else if(key == "acrobatics"){
                convertedSkills.push({skillId: 3, value: value, additionalBonus: null})
            }
            else if(key == "sleight of hand"){
                convertedSkills.push({skillId: 4, value: value, additionalBonus: null})
            }
            else if(key == "stealth"){
                convertedSkills.push({skillId: 5, value: value, additionalBonus: null})
            }
            else if(key == "arcana"){
                convertedSkills.push({skillId: 6, value: value, additionalBonus: null})
            }
            else if(key == "hHistory"){
                convertedSkills.push({skillId: 7, value: value, additionalBonus: null})
            }
            else if(key == "investigation"){
               convertedSkills.push({skillId: 8, value: value, additionalBonus: null})
            }
            else if(key == "nature"){
                convertedSkills.push({skillId: 9, value: value, additionalBonus: null})
            }
            else if(key == "religion"){
                convertedSkills.push({skillId: 10, value: value, additionalBonus: null})
            }
            else if(key == "animal handling"){
                convertedSkills.push({skillId: 11, value: value, additionalBonus: null})
            }
            else if(key == "insight"){
                convertedSkills.push({skillId: 12, value: value, additionalBonus: null})
            }
            else if(key == "medicine"){
                convertedSkills.push({skillId: 13, value: value, additionalBonus: null})
            }
            else if(key == "perception"){
                convertedSkills.push({skillId: 14, value: value, additionalBonus: null})
            }
            else if(key == "survival"){
                convertedSkills.push({skillId: 15, value: value, additionalBonus: null})
            }
            else if(key == "deception"){
                convertedSkills.push({skillId: 16, value: value, additionalBonus: null})
            }
            else if(key == "intimidation"){
                convertedSkills.push({skillId: 17, value: value, additionalBonus: null})
            }
            else if(key == "performance"){
                convertedSkills.push({skillId: 18, value: value, additionalBonus: null})
            }
            else if(key == "persuation"){
                convertedSkills.push({skillId: 19, value: value, additionalBonus: null})
            }       
        });
        monsterData.skills = convertedSkills;


        let convertedSenses = [];
        //TO DO VISION UPDATE: senseId's here to reference for fetching other senses
        if(monsterData.blindsight_range){
            convertedSenses.push({senseId: 1, notes: `${monsterData.blindsight_range} ft.`})
        }
        if(monsterData.darkvision_range){
            convertedSenses.push({senseId: 2, notes: `${monsterData.darkvision_range} ft.`})
        }
        if(monsterData.tremorsense_range){
            convertedSenses.push({senseId: 3, notes: `${monsterData.tremorsense_range} ft.`})
        }
        if(monsterData.truesight_range){
            convertedSenses.push({senseId: 4, notes: `${monsterData.truesight_range} ft.`})
        }
         
        monsterData.senses = convertedSenses;

        if(monsterData.challenge_rating >= 1){
          monsterData.challengeRatingId = monsterData.challenge_rating + 4
        }
        else if(monsterData.challenge_rating == 0){
          monsterData.challengeRatingId = 1
        }
        else if(monsterData.challenge_rating == 0.125){
          monsterData.challengeRatingId = 2
        }
        else if(monsterData.challenge_rating == 0.25){
          monsterData.challengeRatingId = 3
        }
        else if(monsterData.challenge_rating == 0.5){
          monsterData.challengeRatingId = 4
        }
        monsterData.sourceId = monsterData.document?.key;    
        monsterData.hitPointDice = {};
        if(!monsterData.hit_dice){
            monsterData.hitPointDice.diceCount = 0;
            monsterData.hitPointDice.diceValue = 0;
            monsterData.hitPointDice.fixedValue = monsterData.hit_points;
        }else{
            const hitDiceMatch = monsterData.hit_dice.match(/(\d*)d(\d+)(\+(\d+))?/);
            if(hitDiceMatch){
                monsterData.hitPointDice.diceCount = hitDiceMatch[1] ? parseInt(hitDiceMatch[1]) : 1;
                monsterData.hitPointDice.diceValue = parseInt(hitDiceMatch[2]);
                if(hitDiceMatch[4]){
                    monsterData.hitPointDice.fixedValue = parseInt(hitDiceMatch[4]);
                }
            }
        }
        
        monsterData.hitPointDice.diceString = monsterData.hit_dice;
        monsterData.averageHitPoints = monsterData.hit_points;
        monsterData.armorClass = monsterData.armor_class;
        monsterData.armorClassDescription = monsterData.armor_detail;  

        if(monsterData.size.name == 'Tiny'){
            monsterData.sizeId = 2
        }
        else if(monsterData.size.name == 'Small' ){
            monsterData.sizeId = 3
        }
        else if(monsterData.size.name == 'Medium' ){
            monsterData.sizeId = 4
        }
        else if(monsterData.size.name == 'Large' ){
            monsterData.sizeId = 5
        }
        else if(monsterData.size.name == 'Huge' ){
            monsterData.sizeId = 6
        }
        else if(monsterData.size.name == 'Gargantuan' ){
            monsterData.sizeId = 7
        }

        monsterData.savingThrows = [];
        Object.entries(monsterData.saving_throws).forEach(([key, value]) => {
            const abilityMod = monsterData.ability_scores?.[key] ? Math.floor((monsterData.ability_scores[key] - 10) / 2) : 0;
            const proficiencyBonus = monsterData.proficiency_bonus ?? window.ddbConfigJson["challengeRatings"]?.find(obj => obj.id === monsterData.challengeRatingId)?.proficiencyBonus ?? 2;
            value = value - abilityMod - proficiencyBonus;
            if(key == "strength"){      
                monsterData.savingThrows.push({statId: 1, bonusModifier: value})
            }
            else if(key == "dexterity"){
                monsterData.savingThrows.push({statId: 2, bonusModifier: value})
            }
            else if(key == "constitution"){
                monsterData.savingThrows.push({statId: 3, bonusModifier: value})
            }
            else if(key == "intelligence"){
                monsterData.savingThrows.push({statId: 4, bonusModifier: value})
            }
            else if(key == "wisdom"){
                monsterData.savingThrows.push({statId: 5, bonusModifier: value})
            }
            else if(key == "charisma"){
                monsterData.savingThrows.push({statId: 6, bonusModifier: value})
            }
        });

        monsterData.movements = [];
        const distanceUnit = monsterData.speed.unit;
        const hover = monsterData.speed.hover;
        Object.entries(monsterData.speed).forEach(([key, value]) => {
            if(key == "walk"){
                monsterData.movements.push({movementId: 1, speed: `${value} ${distanceUnit}`, name: "walk"})
            }
            else if(key == "burrow"){
                monsterData.movements.push({movementId: 2, speed: `${value} ${distanceUnit}`, name: "burrow"})
            }
            else if(key == "climb"){
                monsterData.movements.push({movementId: 3, speed: `${value} ${distanceUnit}`, name: "climb"})
            }
            else if(key == "fly"){
                monsterData.movements.push({movementId: 4, speed: `${value} ${distanceUnit}`, name: hover == true ? "hover" : "fly"})
            }
            else if(key == "swim"){
                monsterData.movements.push({movementId: 5, speed: `${value} ${distanceUnit}`, name: "swim"})
            }
        })

        monsterData.languages = monsterData.languages.as_string;

        return monsterData;
}
function getPersonalityTrait(){
    let tokenPersonality = {
        1: "Accessible",
        2: "Active",
        3: "Adaptable",
        4: "Admirable",
        5: "Adventurous",
        6: "Agreeable",
        7: "Alert",
        8: "Allocentric",
        9: "Amiable",
        10: "Anticipative",
        11: "Appreciative",
        12: "Articulate",
        13: "Aspiring",
        14: "Athletic",
        15: "Attractive",
        16: "Balanced",
        17: "Benevolent",
        18: "Brilliant",
        19: "Calm",
        20: "Capable",
        21: "Captivating",
        22: "Caring",
        23: "Challenging",
        24: "Charismatic",
        25: "Charming",
        26: "Cheerful",
        27: "Clean",
        28: "Clear-headed",
        29: "Clever",
        30: "Colorful",
        31: "Companionly",
        32: "Compassionate",
        33: "Conciliatory",
        34: "Confident",
        35: "Conscientious",
        36: "Considerate",
        37: "Constant",
        38: "Contemplative",
        39: "Cooperative",
        40: "Courageous",
        41: "Courteous",
        42: "Creative",
        43: "Cultured",
        44: "Curious",
        45: "Daring",
        46: "Debonair",
        47: "Decent",
        48: "Decisive",
        49: "Dedicated",
        50: "Deep",
        51: "Dignified",
        52: "Directed",
        53: "Disciplined",
        54: "Discreet",
        55: "Dramatic",
        56: "Dutiful",
        57: "Dynamic",
        58: "Earnest",
        59: "Ebullient",
        60: "Educated",
        61: "Efficient",
        62: "Elegant",
        63: "Eloquent",
        64: "Empathetic",
        65: "Energetic",
        66: "Enthusiastic",
        67: "Esthetic",
        68: "Exciting",
        69: "Extraordinary",
        70: "Fair",
        71: "Faithful",
        72: "Farsighted",
        73: "Felicific",
        74: "Firm",
        75: "Flexible",
        76: "Focused",
        77: "Forecful",
        78: "Forgiving",
        79: "Forthright",
        80: "Freethinking",
        81: "Friendly",
        82: "Fun-loving",
        83: "Gallant",
        84: "Generous",
        85: "Gentle",
        86: "Genuine",
        87: "Good-natured",
        88: "Gracious",
        89: "Hardworking",
        90: "Healthy",
        91: "Hearty",
        92: "Helpful",
        93: "Herioc",
        94: "High-minded",
        95: "Honest",
        96: "Honorable",
        97: "Humble",
        98: "Humorous",
        99: "Idealistic",
        100: "Imaginative",
        101: "Impressive",
        102: "Incisive",
        103: "Incorruptible",
        104: "Independent",
        105: "Individualistic",
        106: "Innovative",
        107: "Inoffensive",
        108: "Insightful",
        109: "Insouciant",
        110: "Intelligent",
        111: "Intuitive",
        112: "Invulnerable",
        113: "Kind",
        114: "Knowledge",
        115: "Leaderly",
        116: "Leisurely",
        117: "Liberal",
        118: "Logical",
        119: "Lovable",
        120: "Loyal",
        121: "Lyrical",
        122: "Magnanimous",
        123: "Many-sided",
        124: "Masculine  (Manly)",
        125: "Mature",
        126: "Methodical",
        127: "Maticulous",
        128: "Moderate",
        129: "Modest",
        130: "Multi-leveled",
        131: "Neat",
        132: "Nonauthoritarian",
        133: "Objective",
        134: "Observant",
        135: "Open",
        136: "Optimistic",
        137: "Orderly",
        138: "Organized",
        139: "Original",
        140: "Painstaking",
        141: "Passionate",
        142: "Patient",
        143: "Patriotic",
        144: "Peaceful",
        145: "Perceptive",
        146: "Perfectionist",
        147: "Personable",
        148: "Persuasive",
        149: "Planful",
        150: "Playful",
        151: "Polished",
        152: "Popular",
        153: "Practical",
        154: "Precise",
        155: "Principled",
        156: "Profound",
        157: "Protean",
        158: "Protective",
        159: "Providential",
        160: "Prudent",
        161: "Punctual",
        162: "Purposeful",
        163: "Rational",
        164: "Realistic",
        165: "Reflective",
        166: "Relaxed",
        167: "Reliable",
        168: "Resourceful",
        169: "Respectful",
        170: "Responsible",
        171: "Responsive",
        172: "Reverential",
        173: "Romantic",
        174: "Rustic",
        175: "Sage",
        176: "Sane",
        177: "Scholarly",
        178: "Scrupulous",
        179: "Secure",
        180: "Selfless",
        181: "Self-critical",
        182: "Self-defacing",
        183: "Self-denying",
        184: "Self-reliant",
        185: "Self-sufficent",
        186: "Sensitive",
        187: "Sentimental",
        188: "Seraphic",
        189: "Serious",
        190: "Sexy",
        191: "Sharing",
        192: "Shrewd",
        193: "Simple",
        194: "Skillful",
        195: "Sober",
        196: "Sociable",
        197: "Solid",
        198: "Sophisticated",
        199: "Spontaneous",
        200: "Sporting",
        201: "Stable",
        202: "Steadfast",
        203: "Steady",
        204: "Stoic",
        205: "Strong",
        206: "Studious",
        207: "Suave",
        208: "Subtle",
        209: "Sweet",
        210: "Sympathetic",
        211: "Systematic",
        212: "Tasteful",
        213: "Teacherly",
        214: "Thorough",
        215: "Tidy",
        216: "Tolerant",
        217: "Tractable",
        218: "Trusting",
        219: "Uncomplaining",
        220: "Understanding",
        221: "Undogmatic",
        222: "Unfoolable",
        223: "Upright",
        224: "Urbane",
        225: "Venturesome",
        226: "Vivacious",
        227: "Warm",
        228: "Well-bred",
        229: "Well-read",
        230: "Well-rounded",
        231: "Winning",
        232: "Wise",
        233: "Witty",
        234: "Youthful",
        235: "Absentminded",
        236: "Aggressive",
        237: "Ambitious",
        238: "Amusing",
        239: "Artful",
        240: "Ascetic",
        241: "Authoritarian",
        242: "Big-thinking",
        243: "Boyish",
        244: "Breezy",
        245: "Businesslike",
        246: "Busy",
        247: "Casual",
        248: "Cerebral",
        249: "Chummy",
        250: "Circumspect",
        251: "Competitive",
        252: "Complex",
        253: "Confidential",
        254: "Conservative",
        255: "Contradictory",
        256: "Crisp",
        257: "Cute",
        258: "Deceptive",
        259: "Determined",
        260: "Dominating",
        261: "Dreamy",
        262: "Driving",
        263: "Droll",
        264: "Dry",
        265: "Earthy",
        266: "Effeminate",
        267: "Emotional",
        268: "Enigmatic",
        269: "Experimental",
        270: "Familial",
        271: "Folksy",
        272: "Formal",
        273: "Freewheeling",
        274: "Frugal",
        275: "Glamorous",
        276: "Guileless",
        277: "High-spirited",
        278: "Huried",
        279: "Hypnotic",
        280: "Iconoclastic",
        281: "Idiosyncratic",
        282: "Impassive",
        283: "Impersonal",
        284: "Impressionable",
        285: "Intense",
        286: "Invisible",
        287: "Irreligious",
        288: "Irreverent",
        289: "Maternal",
        290: "Mellow",
        291: "Modern",
        292: "Moralistic",
        293: "Mystical",
        294: "Neutral",
        295: "Noncommittal",
        296: "Noncompetitive",
        297: "Obedient",
        298: "Old-fashioned",
        299: "Ordinary",
        300: "Outspoken",
        301: "Paternalistic",
        302: "Physical",
        303: "Placid",
        304: "Political",
        305: "Predictable",
        306: "Preoccupied",
        307: "Private",
        308: "Progressive",
        309: "Proud",
        310: "Pure",
        311: "Questioning",
        312: "Quiet",
        313: "Religious",
        314: "Reserved",
        315: "Restrained",
        316: "Retiring",
        317: "Sarcastic",
        318: "Self-conscious",
        319: "Sensual",
        320: "Skeptical",
        321: "Smooth",
        322: "Soft",
        323: "Solemn",
        324: "Solitary",
        325: "Stern",
        326: "Stolid",
        327: "Strict",
        328: "Stubborn",
        329: "Stylish",
        330: "Subjective",
        331: "Surprising",
        332: "Soft",
        333: "Tough",
        334: "Unaggressive",
        335: "Unambitious",
        336: "Unceremonious",
        337: "Unchanging",
        338: "Undemanding",
        339: "Unfathomable",
        340: "Unhurried",
        341: "Uninhibited",
        342: "Unpatriotic",
        343: "Unpredicatable",
        344: "Unreligious",
        345: "Unsentimental",
        346: "Whimsical",
        347: "Abrasive",
        348: "Abrupt",
        349: "Agonizing",
        350: "Aimless",
        351: "Airy",
        352: "Aloof",
        353: "Amoral",
        354: "Angry",
        355: "Anxious",
        356: "Apathetic",
        357: "Arbitrary",
        358: "Argumentative",
        359: "Arrogantt",
        360: "Artificial",
        361: "Asocial",
        362: "Assertive",
        363: "Astigmatic",
        364: "Barbaric",
        365: "Bewildered",
        366: "Bizarre",
        367: "Bland",
        368: "Blunt",
        369: "Boisterous",
        370: "Brittle",
        371: "Brutal",
        372: "Calculating",
        373: "Callous",
        374: "Cantakerous",
        375: "Careless",
        376: "Cautious",
        377: "Charmless",
        378: "Childish",
        379: "Clumsy",
        380: "Coarse",
        381: "Cold",
        382: "Colorless",
        383: "Complacent",
        384: "Complaintive",
        385: "Compulsive",
        386: "Conceited",
        387: "Condemnatory",
        388: "Conformist",
        389: "Confused",
        390: "Contemptible",
        391: "Conventional",
        392: "Cowardly",
        393: "Crafty",
        394: "Crass",
        395: "Crazy",
        396: "Criminal",
        397: "Critical",
        398: "Crude",
        399: "Cruel",
        400: "Cynical",
        401: "Decadent",
        402: "Deceitful",
        403: "Delicate",
        404: "Demanding",
        405: "Dependent",
        406: "Desperate",
        407: "Destructive",
        408: "Devious",
        409: "Difficult",
        410: "Dirty",
        411: "Disconcerting",
        412: "Discontented",
        413: "Discouraging",
        414: "Discourteous",
        415: "Dishonest",
        416: "Disloyal",
        417: "Disobedient",
        418: "Disorderly",
        419: "Disorganized",
        420: "Disputatious",
        421: "Disrespectful",
        422: "Disruptive",
        423: "Dissolute",
        424: "Dissonant",
        425: "Distractible",
        426: "Disturbing",
        427: "Dogmatic",
        428: "Domineering",
        429: "Dull",
        430: "Easily Discouraged",
        431: "Egocentric",
        432: "Enervated",
        433: "Envious",
        434: "Erratic",
        435: "Escapist",
        436: "Excitable",
        437: "Expedient",
        438: "Extravagant",
        439: "Extreme",
        440: "Faithless",
        441: "False",
        442: "Fanatical",
        443: "Fanciful",
        444: "Fatalistic",
        445: "Fawning",
        446: "Fearful",
        447: "Fickle",
        448: "Fiery",
        449: "Fixed",
        450: "Flamboyant",
        451: "Foolish",
        452: "Forgetful",
        453: "Fraudulent",
        454: "Frightening",
        455: "Frivolous",
        456: "Gloomy",
        457: "Graceless",
        458: "Grand",
        459: "Greedy",
        460: "Grim",
        461: "Gullible",
        462: "Hateful",
        463: "Haughty",
        464: "Hedonistic",
        465: "Hesitant",
        466: "Hidebound",
        467: "High-handed",
        468: "Hostile",
        469: "Ignorant",
        470: "Imitative",
        471: "Impatient",
        472: "Impractical",
        473: "Imprudent",
        474: "Impulsive",
        475: "Inconsiderate",
        476: "Incurious",
        477: "Indecisive",
        478: "Indulgent",
        479: "Inert",
        480: "Inhibited",
        481: "Insecure",
        482: "Insensitive",
        483: "Insincere",
        484: "Insulting",
        485: "Intolerant",
        486: "Irascible",
        487: "Irrational",
        488: "Irresponsible",
        489: "Irritable",
        490: "Lazy",
        491: "Libidinous",
        492: "Loquacious",
        493: "Malicious",
        494: "Mannered",
        495: "Mannerless",
        496: "Mawkish",
        497: "Mealymouthed",
        498: "Mechanical",
        499: "Meddlesome",
        500: "Melancholic",
        501: "Meretricious",
        502: "Messy",
        503: "Miserable",
        504: "Miserly",
        505: "Misguided",
        506: "Mistaken",
        507: "Money-minded",
        508: "Monstrous",
        509: "Moody",
        510: "Morbid",
        511: "Muddle-headed",
        512: "Naive",
        513: "Narcissistic",
        514: "Narrow",
        515: "Narrow-minded",
        516: "Natty",
        517: "Negativistic",
        518: "Neglectful",
        519: "Neurotic",
        520: "Nihilistic",
        521: "Obnoxious",
        522: "Obsessive",
        523: "Obvious",
        524: "Odd",
        525: "Offhand",
        526: "One-dimensional",
        527: "One-sided",
        528: "Opinionated",
        529: "Opportunistic",
        530: "Oppressed",
        531: "Outrageous",
        532: "Overimaginative",
        533: "Paranoid",
        534: "Passive",
        535: "Pedantic",
        536: "Perverse",
        537: "Petty",
        538: "Pharisaical",
        539: "Phlegmatic",
        540: "Plodding",
        541: "Pompous",
        542: "Possessive",
        543: "Power-hungry",
        544: "Predatory",
        545: "Prejudiced",
        546: "Presumptuous",
        547: "Pretentious",
        548: "Prim",
        549: "Procrastinating",
        550: "Profligate",
        551: "Provocative",
        552: "Pugnacious",
        553: "Puritanical",
        554: "Quirky",
        555: "Reactionary",
        556: "Reactive",
        557: "Regimental",
        558: "Regretful",
        559: "Repentant",
        560: "Repressed",
        561: "Resentful",
        562: "Ridiculous",
        563: "Rigid",
        564: "Ritualistic",
        565: "Rowdy",
        566: "Ruined",
        567: "Sadistic",
        568: "Sanctimonious",
        569: "Scheming",
        570: "Scornful",
        571: "Secretive",
        572: "Sedentary",
        573: "Selfish",
        574: "Self-indulgent",
        575: "Shallow",
        576: "Shortsighted",
        577: "Shy",
        578: "Silly",
        579: "Single-minded",
        580: "Sloppy",
        581: "Slow",
        582: "Sly",
        583: "Small-thinking",
        584: "Softheaded",
        585: "Sordid",
        586: "Steely",
        587: "Stiff",
        588: "Strong-willed",
        589: "Stupid",
        590: "Submissive",
        591: "Superficial",
        592: "Superstitious",
        593: "Suspicious",
        594: "Tactless",
        595: "Tasteless",
        596: "Tense",
        597: "Thievish",
        598: "Thoughtless",
        599: "Timid",
        600: "Transparent",
        601: "Treacherous",
        602: "Trendy",
        603: "Troublesome",
        604: "Unappreciative",
        605: "Uncaring",
        606: "Uncharitable",
        607: "Unconvincing",
        608: "Uncooperative",
        609: "Uncreative",
        610: "Uncritical",
        611: "Unctuous",
        612: "Undisciplined",
        613: "Unfriendly",
        614: "Ungrateful",
        615: "Unhealthy",
        616: "Unimaginative",
        617: "Unimpressive",
        618: "Unlovable",
        619: "Unpolished",
        620: "Unprincipled",
        621: "Unrealistic",
        622: "Unreflective",
        623: "Unreliable",
        624: "Unrestrained",
        625: "Unself-critical",
        626: "Unstable",
        627: "Vacuous",
        628: "Vague",
        629: "Venal",
        630: "Venomous",
        631: "Vindictive",
        632: "Vulnerable",
        633: "Weak",
        634: "Weak-willed",
        635: "Well-meaning",
        636: "Willful",
        637: "Wishful",
        638: "Zany",
    }

    return tokenPersonality[Math.floor(Math.random() * 638) + 1];

}



