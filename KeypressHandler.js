var altHeld = false;
var ctrlHeld = false;
var shiftHeld = false;
var arrowKeysHeld = [0, 0, 0, 0];

const sb_scroll_style = "avtt-scroll-hidden"



function init_keypress_handler(){

document.addEventListener('keydown', (e) => {
  if (!window.DRAGGING) return;

  if (e.repeat && !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault();
    e.stopImmediatePropagation();
  }
}, true);
document.addEventListener('keydown', pcTemplateTabKey);
Mousetrap.bind('c', function () {       //combat tracker
    $('#combat_button').click()
});
async function pop_up_selected_token_images(tokenIds = window.CURRENTLY_SELECTED_TOKENS) {
	const tokens = (tokenIds || []).map(id => window.TOKEN_OBJECTS[id]).filter(Boolean);
	if (tokens.length === 0) return;

	await ensureTokenMonsterData(tokens);
	const items = await Promise.all(tokens.map(getTokenPopupItem));

	const popup = {
		items: items.length > 1 ? items : items[0],
		closeOnContentClick: true
	};
	if (items.length > 1) popup.gallery = { enabled: true };
	$.magnificPopup.open(popup, 0);
}
window.pop_up_selected_token_images = pop_up_selected_token_images;
Mousetrap.bind('i', function(){
    pop_up_selected_token_images();
})

Mousetrap.bind('d', function () {       //draw menu
    $('#draw_button').click()
});

Mousetrap.bind('t', function () {       //draw menu
    if (window.DM){
        $('#text_button').click()
    }
});

Mousetrap.bind('a', function () {       //aoe menu
    $('#aoe_button').click()
    return false;
});

Mousetrap.bind('f', function () {       //fog menu
    if (window.DM){
        $('#fog_button').click()
    }
});


Mousetrap.bind('n', function () {   //while combat menu is open, press n to cycle next in initiative order
    if(window.DM && $('#combat_tracker_inside').attr('style') == 'display: block;') {
        $('#combat_next_button').click()
    }
});

Mousetrap.bind('r', function () {       //ruler
    $('#ruler_button').click()
});


Mousetrap.bind('s', function () {       //select
    $('#select-button').click()
});

Mousetrap.bind('e', function () {       //elev
    if(shiftHeld)
        return;
    $('#elev_button').click()
});

Mousetrap.bind('v', function () {       //video toggle 
    if(shiftHeld)
        return;

    $('#peerVideo_switch').click()
});

function fKeySaveLocation(e){
    e.preventDefault();
    window.savedLocations = {
        ...window.savedLocations,
        [e.key]: {
            zoom: window.ZOOM,
            scrollX: window.scrollX,
            scrollY: window.scrollY
        }
    }
    showTempMessage(`Location ${e.key} saved`, { fadeDelay:600, fadeTime:400 });
}
function fKeyGoToLocation(e){
    e.preventDefault();
    const locData = window.savedLocations?.[e.key];
    if(!locData) return;
    change_zoom(locData.zoom);
    window.scrollTo({left: locData.scrollX, top: locData.scrollY, behavior: 'smooth'});
}
Mousetrap.bind(['shift+f1', 'shift+f2', 'shift+f3', 'shift+f4'], function (e) {    
    fKeySaveLocation(e);
})
Mousetrap.bind(['f1', 'f2', 'f3', 'f4'], function (e) {    
    fKeyGoToLocation(e);
})

Mousetrap.bind('shift+v', function () {    
    if(window.SelectedTokenVision == true && $('#selected_token_vision .ddbc-tab-options__header-heading--is-active').length==0){
        window.SelectedTokenVision = false;
        if(window.DM)
            do_check_token_visibility();       
    }
    else{
        window.SelectedTokenVision = true;
    }
   redraw_light();
});

Mousetrap.bind('=', function () {       //zoom plus
    if($('.roll-mod-container').hasClass('show')){
        $('.roll-button-mod.plus').trigger('pointerdown');;
    }
    else if(window.numpadRollFormula != undefined){
        if(window.numpadRollFormulaMod == undefined)
            window.numpadRollFormulaMod = 0;
        window.numpadRollFormulaMod = window.numpadRollFormulaMod+1
        updateDisplayedDiceFormula();
    }
    else{
        $('#zoom_plus').click()
    }
});

Mousetrap.bind(["1","2","3","4","5","6","7","8","9","shift+1","shift+2","shift+3","shift+4","shift+5","shift+6","shift+7","shift+8","shift+9"], function (e, combo) {
    e.preventDefault();  
    let numberPressed = parseInt(combo.replace('shift+',''));
    hotkeyDice(numberPressed);
});


Mousetrap.bind("n", function (e) {
    if(window.DM)
        $('#combat_next_button').click();
    else
        $('#combat_tracker_inside #endplayerturn').click();

});
Mousetrap.bind("p", function (e) {
    $('#combat_prev_button').click();
});
/*menu specific shortcuts, select the nth element of menu when it's open
function handle_menu_number_press(e) {
    const visibleMenuId = `#${$('[id*="_menu"].visible').attr("id")}`
    const button = $(`${visibleMenuId} .menu-option:eq(${parseInt(e.key) -1})`)
    $(button).click()
    $(button).children().first().focus()
}
Mousetrap.bind(["1","2","3","4","5","6","7","8","9"], function (e) {
    handle_menu_number_press(e)
});*/
Mousetrap.bind('b', function () {       //zoom plus
    if(shiftHeld)
        return;
    open_selected_token_stat();
});
Mousetrap.bind('shift+b', function () {       //zoom plus
    popout_all_selected_token_stat();
    shiftHeld = false;
});
Mousetrap.bind('h', function () {       //zoom plus
    const selectedTokens = window.CURRENTLY_SELECTED_TOKENS;
    const className = determine_hidden_classname(selectedTokens);
    const hideAll = className.includes('some-active');
    for(let id of selectedTokens){
        const token = window.TOKEN_OBJECTS[id];
        if (hideAll || token.options.hidden !== true) {
            token.hide();
        } else {
            token.show();
        }
    }
}); 
Mousetrap.bind('+', function () {       //zoom plus
    if($('.roll-mod-container').hasClass('show')){
        $('.roll-button-mod.plus').trigger('pointerdown');
    }
    else if(window.numpadRollFormula != undefined){
        if(window.numpadRollFormulaMod == undefined)
            window.numpadRollFormulaMod = 0;
        window.numpadRollFormulaMod = window.numpadRollFormulaMod+1;
        updateDisplayedDiceFormula();
    }
    else{
        $('#zoom_plus').click()
    }
});

Mousetrap.bind('-', function () {       //zoom minus
    if($('.roll-mod-container').hasClass('show')){
        $('.roll-button-mod.minus').trigger('pointerdown');
    }
    else if(window.numpadRollFormula != undefined){
        if(window.numpadRollFormulaMod == undefined)
            window.numpadRollFormulaMod = 0;
        window.numpadRollFormulaMod = window.numpadRollFormulaMod-1;
        updateDisplayedDiceFormula();
    }
    else{
        $('#zoom_minus').click()
    }
});
Mousetrap.bind('enter', function () {       //zoom minus
    if($('.roll-mod-container').hasClass('show')){
        const pointerEvent = new MouseEvent('pointerdown', {
            bubbles: true,
            cancelable: true,
            clientX: 0,
            clientY: 0
        });
        $('#sendRoll')[0].dispatchEvent(pointerEvent);
    }   
    else if(window.numpadRollFormula != undefined){
        if(window.numpadRollFormulaMod == undefined)
            window.numpadRollFormulaMod = 0

        let rollFormula;
        const action = window.numpadRollFormula.replace(diceRollCommandRegex, "").replace(allowedExpressionCharactersRegex, "");
        const expression = window.numpadRollFormula.replace(diceRollCommandRegex, "").match(allowedExpressionCharactersRegex)?.[0];
   
        if(window.numpadRollFormula.match(/^-/)){
            rollFormula = `${window.numpadRollFormulaMod}${expression}`
        }
        else if(window.numpadRollFormulaMod == 0){
            rollFormula = expression.replace(/^\+/, '');
        }
        else{
            rollFormula = `${expression.replace(/^\+/, '')}${window.numpadRollFormulaMod > 0 ? `+${window.numpadRollFormulaMod}` : `${window.numpadRollFormulaMod}`}`
        }
        const rollData = DiceRoll.fromSlashCommand(`/r ${rollFormula}${action}`);
        window.diceRoller.roll(rollData); 
        
        $('#displayedDiceFormula').remove();
        delete window.numpadRollFormulaMod;
        delete window.numpadRollFormula;
    }
});

Mousetrap.bind('mod+space', function (e) {    
    e.preventDefault();
    $('#combat_area tr[data-current=1] .findTokenCombatButton').click();
});

Mousetrap.bind('0', function () {   
    $('#zoom_fit').click()
});

Mousetrap.bind('space', function (e) {     //collapse/show character sheet
	e.preventDefault();
    if(shiftHeld)
        return;
    if(!window.DM) {
        $('#sheet_button').click()
    }
    else{
        $('#pause_players').click()
    }
});
Mousetrap.bind('shift+space', function (e) {     
    e.preventDefault();
    if(!window.DM) {
        let tokenId = $(`.token[data-id*='${window.PLAYER_ID}']`).attr('data-id');
        if(tokenId != undefined)
            window.TOKEN_OBJECTS[tokenId].highlight();   
    }
});
Mousetrap.bind('shift+s', function (e) { 
    e.preventDefault();
    if ($('#grid_snap_drawings .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')) {
        $('#grid_snap_drawings .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', false)
        window.toggleDrawingSnap = false;
    } else {
        $('#grid_snap_drawings .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', true)
        window.toggleDrawingSnap = true;
    }
});
           
Mousetrap.bind('shift+g', function () { //toggle high visibility grid
    const vtt = $("#VTT");
    grid_overlay_update(window.CURRENT_SCENE_DATA.grid == 1, vtt.css('--grid-overlay-on') !== 'block')
});

Mousetrap.bind('q', function () {       //collapse/show sidebar. (q is next to tab, also used to show/hide elements)
    $('#hide_rightpanel').click()
});

Mousetrap.bind('w', function () {
    if(shiftHeld)
        return;
    $('#wall_button').click()   
});
Mousetrap.bind('shift+w', function () {
    if(window.DM){
        $('#show_walls').toggleClass(['button-enabled', 'ddbc-tab-options__header-heading--is-active']);
        redraw_light_walls();
    }

});
Mousetrap.bind('j', function () {
    if(window.DM){
        $('#snap_walls').toggleClass(['button-enabled', 'ddbc-tab-options__header-heading--is-active']);
        window.SNAP_WALLS = $('#snap_walls').hasClass('button-enabled');
    }
});
    
Mousetrap.bind('shift+e', function () {
    if(window.DM){
        $('#show_elev').toggleClass(['button-enabled', 'ddbc-tab-options__header-heading--is-active']);
        if($('#show_elev').hasClass('button-enabled')){
            redraw_elev(true);
        }
        else{
            redraw_elev();
            $('#elev_legend_window').remove();
        }
    }
       
});
Mousetrap.bind('l', function () {
    if(shiftHeld)
        return;
    $('#vision_button').click()
});
Mousetrap.bind('shift+l', function () {
     if(window.DM){
        $('#select_locked').click();
    }
});
if(is_spectator_page()){
    Mousetrap.bind('shift+k', function () {
        sendPointerEvent('#lock_view_button')
    });
}
Mousetrap.bind('esc', function (e) {     //deselect all buttons
    clear_temp_canvas();
    close_splash();
    $('#displayedDiceFormula').remove();
    delete window.numpadRollFormulaMod;
    delete window.numpadRollFormula;
    dialogCloser(e, true);

    //reselect the current menu to trigger draw stop/reset, allows cancelling polygons or other drawings
    //ensure menu stays open if it was open, as clicking the button again would close it
    const enabledMenuHeader = $('.main-top-buttons>.drawbutton.button-enabled');
    const visibleMenu = $('.top_menu.visible');
    enabledMenuHeader.click();
    visibleMenu.toggleClass('visible', true); 

    close_token_context_menu();
    $(".draggable-token-creation").addClass("drag-cancelled");
    $(".draggable-sidebar-item-reorder").addClass("drag-cancelled");
    try {
        $( '.ui-draggable-dragging' ).draggable("option", { revert: true }).trigger( 'mouseup' ).draggable("option", {revert: false })
    } catch (whoCares) { }
    let elementPreventingSidebarClose = $(".prevent-sidebar-modal-close");
    if (elementPreventingSidebarClose.length > 0) {
        if (elementPreventingSidebarClose.hasClass("sidebar-flyout") || elementPreventingSidebarClose.closest(".sidebar-flyout").length > 0) {
            // it's a flyout... close it
            elementPreventingSidebarClose.remove();
        }
        // any others that we want to close on esc?
    } else {
        // only close the sidebar if there isn't something on the screen explicitly trying to keep it open
        close_sidebar_modal();
    }
    deselect_all_tokens();
    remove_tooltip();
    removeError();
});

//Throttle so the token doesn't immediately fly off map if button is held and set trailing only we can register diagonal movement as 1 move.
const throttleMoveRequest = throttle(() => {
    moveKeyWatch();
}, 25, {leading: false, trailing: true})


//setTimeout so we can be sure diagonal key combos are pressed or not.
function moveKeyWatch() {
    if (arrowKeysHeld[0] && arrowKeysHeld[2]) {
        forSelTokens(function(token){token.moveUpLeft()});
    } 
    else if (arrowKeysHeld[0] && arrowKeysHeld[3]) {
       forSelTokens(function(token){token.moveUpRight()});
    } 
    else if (arrowKeysHeld[1] && arrowKeysHeld[2]) {
       forSelTokens(function(token){token.moveDownLeft()});
    } 
    else if (arrowKeysHeld[1] && arrowKeysHeld[3]) {
       forSelTokens(function(token){token.moveDownRight()});
    } 
    else if (arrowKeysHeld[0]) {
       forSelTokens(function(token){token.moveUp()});
    } 
    else if (arrowKeysHeld[1]) {
       forSelTokens(function(token){token.moveDown()});
    }
    else if (arrowKeysHeld[2]) {
      forSelTokens(function(token){token.moveLeft()});
    }
    else if (arrowKeysHeld[3]) {
       forSelTokens(function(token){token.moveRight()});
    }  
}


Mousetrap.bind('up', function (e) {
    arrowKeysHeld[0] = 1;
    const visibleMenuId = `#${$('[id*="_menu"].visible').attr("id")}`
    if (visibleMenuId){
        // prevent scrolling the window
        e.preventDefault();
        $(`${visibleMenuId} .ddbc-tab-options__header-heading--is-active`).first().parent().prevAll().not("[data-skip='true']").first().children().first().click()
    }
    throttleMoveRequest();
}, 'keydown');
Mousetrap.bind('down', function (e) {
    arrowKeysHeld[1] = 1;
    const visibleMenuId = `#${$('[id*="_menu"].visible').attr("id")}`
    if (visibleMenuId){
        // prevent scrolling the window
        e.preventDefault();
        $(`${visibleMenuId} .ddbc-tab-options__header-heading--is-active`).first().parent().nextAll().not("[data-skip='true']").first().children().first().click()
    }
    throttleMoveRequest();
}, 'keydown');
Mousetrap.bind('left', function (e) {
    arrowKeysHeld[2] = 1;
    if ($("#select-button").hasClass("button-enabled") || !window.DM) {
        e.preventDefault();
    }
    throttleMoveRequest();
}, 'keydown');
Mousetrap.bind('right', function (e) {
    arrowKeysHeld[3] = 1;
    if ($("#select-button").hasClass("button-enabled") || !window.DM) {
        e.preventDefault();    
    }
    throttleMoveRequest();
}, 'keydown');

Mousetrap.bind('up', function (e) {
    setTimeout(()=>{
     arrowKeysHeld[0] = 0;   
    },50)
}, 'keyup');
Mousetrap.bind('down', function (e) {
    setTimeout(()=>{
     arrowKeysHeld[1] = 0;     
    },50)  
}, 'keyup');
Mousetrap.bind('left', function (e) {
    setTimeout(()=>{
     arrowKeysHeld[2] = 0;     
    },50) 
}, 'keyup');
Mousetrap.bind('right', function (e) {
    setTimeout(()=>{
     arrowKeysHeld[3] = 0;   
    },50)          
}, 'keyup');

Mousetrap.bind('alt', function () {
    if (altHeld || window.DRAGGING) 
        return;
    
    altHeld = true;
    window.selectedMenuButton = $('#VTTWRAPPER ~ .ddbc-tab-options--layout-pill>button.button-enabled')
    if (!($('#ruler_button').hasClass('button-enabled'))) {
        $('#ruler_button').click()
    }

    $(window).off('blur.altCheck').one('blur.altCheck', function(){
      altHeld = false;
        if ($('#ruler_button').hasClass('button-enabled')) {
            window.selectedMenuButton.click()
        }
    })
    return false
}, 'keydown');

Mousetrap.bind('alt', function () {
    if ($('#ruler_button').hasClass('button-enabled')) {
        window.selectedMenuButton.click()
    }
    altHeld = false;
    return false
}, 'keyup');



Mousetrap.bind('shift', function () {
    if (shiftHeld == true) 
        return;
    
    shiftHeld = true;   
    $(window).off('blur.shiftCheck').one('blur.shiftCheck', function(){
      shiftHeld = false;
    })
}, 'keydown');

Mousetrap.bind('shift', function () {
    shiftHeld = false;
}, 'keyup');


Mousetrap.bind('mod', function (e) {
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (ctrlHeld == true && window.toggleSnap == true) 
        return;
    
    ctrlHeld=true;
    window.toggleSnap=true;
    $(window).off('blur.ctrlCheck').one('blur.ctrlCheck', function(){
      ctrlHeld = false;
      window.toggleSnap = false;
    })
}, 'keydown');

Mousetrap.bind('mod', function () {
    ctrlHeld=false;
    window.toggleSnap=false;
}, 'keyup');

Mousetrap.bind(['mod+shift', 'shift+mod'], function () {
    ctrlHeld=true;
    shiftHeld=true;
    $(window).off('blur.shiftCheck').one('blur.shiftCheck', function(){
      shiftHeld = false;
    })
    window.toggleSnap=true;
}, 'keydown');



Mousetrap.bind('shift+h', function () {
    unhide_interface();
});

Mousetrap.bind('mod+x', function(e) {
    if (avttHandleFilePickerCut(e)) {
        return;
    }
}, 'keydown');

Mousetrap.bind('mod+c', function(e) {
    if(window.selectedWalls?.length==0){
        copy_selected_tokens();
    }
    else{
        copy_selected_walls();
    }
    
});
Mousetrap.bind('shift+p', function(e) {
    if(!window.DM)
        return;
    open_portal_config();
});
Mousetrap.bind('shift+mod+v', async function(e) {
    if(!window.DM)
        return;
    if($('#temp_overlay:hover, #capture_mouse:hover').length==0)
        return;
    const tokenId = uuid();
    const items = await navigator.clipboard.read();
    const parts = await Promise.all(items.map(async item => {
        const type = item.types.includes('text/html')
            ? 'text/html'
            : item.types.includes('text/plain') ? 'text/plain' : null;

        if (!type) return '';

        const content = await (await item.getType(type)).text();
        if (type === 'text/html') return content;

        return content
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replace(/\r?\n/g, '<br>');
    }));

    const template = document.createElement('template');
    template.innerHTML = basic_sanitize_html(parts.join('<br>'));
    template.content.querySelectorAll('.block-send-to-game-log, .add-monster, .add-token-note').forEach(element => element.remove());
    template.content.querySelectorAll('[style]').forEach(element => {
        element.style.removeProperty('color');
        element.style.removeProperty('-webkit-text-fill-color');
        Array.from(element.style).forEach(property => {
            if (property === 'background' || property.startsWith('background-')) {
                element.style.removeProperty(property);
            }
        });
        if (!element.matches('img, video, svg, svg *, input')) {
            ['width', 'min-width', 'max-width', 'inline-size', 'min-inline-size', 'max-inline-size'].forEach(property => {
                const value = element.style.getPropertyValue(property).trim();
                if (value && !/^(?:\d*\.?\d+%|auto|none|min-content|max-content|fit-content|inherit|initial|unset|revert|revert-layer)$/i.test(value)) {
                    element.style.removeProperty(property);
                }
            });
        }
        if (!element.style.cssText) element.removeAttribute('style');
    });
    const preservedEmptyElements = 'area, base, br, col, embed, hr, img, input, link, meta, param, source, track, wbr, video, path, polygon, rect, circle';
    Array.from(template.content.querySelectorAll('*')).reverse().forEach(element => {
        if (element.matches(preservedEmptyElements)) return;
        if (element.children.length === 0 && !element.textContent.replace(/[\u200B-\u200D\uFEFF]/g, '').trim()) {
            element.remove();
        }
    });

    const text = template.innerHTML;
    const plainContent = template.content.cloneNode(true);
    plainContent.querySelectorAll('br').forEach(element => element.replaceWith('\n'));
    plainContent.querySelectorAll('p, div, h1, h2, h3, h4, h5, h6, li, tr, aside').forEach(element => {
        element.prepend('\n');
        element.append('\n');
    });


    const firstLine = plainContent.textContent.replace(/[\u200B-\u200D\uFEFF]/g, '')
        .split(/\r?\n/).map(line => line.trim()).find(Boolean) || '';

    let number = null;
    const startMatch = firstLine.match(/^(?:\p{L}+)?(\d{1,2})\b/u);
    if (startMatch) {
        number = startMatch[1];
    } else{
        const endMatch = firstLine.match(/(?:\p{L}+)?(\d{1,2})[^\p{L}]*$/u);
        if (endMatch) {
            number = endMatch[1];
        }
    }
    const findId = number 
        ? `_AboveVTT_Tokens_Numbers_${number.length>1 ? number : `0${number}`}` 
        : "_AboveVTT_Tokens_Letters_____Exclamation_Mark";
    
    const listItem = window.tokenListItems.find(d=> d.id == findId);
    const shortenedFirstLine = firstLine.slice(0, 50);
    const options = {id: tokenId, name: shortenedFirstLine};

    window.JOURNAL.notes[tokenId] = {
        title: shortenedFirstLine,
        text: `<p>${text}</p>`,
        plain: '',
        player: true
    }
    window.JOURNAL.persist();
    create_and_place_token(listItem, true, undefined, window.cursor_x, window.cursor_y, undefined, undefined, undefined, options);
})

Mousetrap.bind('mod+v', async function(e) {
    if (await avttHandleFilePickerPaste(e)) {
        return;
    }
    if($('#temp_overlay:hover, #capture_mouse:hover').length>0){
        if(window.TOKEN_PASTE_BUFFER?.[0]?.wall == undefined){
            paste_selected_tokens(window.cursor_x, window.cursor_y);
        }else{
            paste_selected_walls(window.cursor_x, window.cursor_y);
        }
        
    } 
    else {

        let center = center_of_view();
        if(window.TOKEN_PASTE_BUFFER?.[0]?.wall == undefined){
            paste_selected_tokens(center.x, center.y);
        }else{
            paste_selected_walls(center.x, center.y);
        }
    }
});
Mousetrap.bind('mod+a', function (e) {    
    if($('#wall_button').hasClass('button-enabled') && $('#edit_wall').hasClass('button-enabled')){
        e.preventDefault();
        window.selectedWalls = [];  
        const walls = window.DRAWINGS.filter(d => (d[1] == "wall" && d[0].includes("line")));
        for(let i=0; i<walls.length; i++){

            let wallInitialScale = walls[i][8];
            let scale_factor = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1;
            let adjustedScale = walls[i][8]/window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion;                

            let pt1 = {
                x: walls[i][3]/adjustedScale,
                y: walls[i][4]/adjustedScale
            };
            let pt2 =  {
                x: walls[i][5]/adjustedScale,
                y: walls[i][6]/adjustedScale
            };


        
            const [x1,y1,x2,y2] = [walls[i][3], walls[i][4], walls[i][5], walls[i][6]];
            const doorTokenId = `${x1}${y1}${x2}${y2}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','');
            const drawIndex = window.DRAWINGS.findIndex(d => JSON.stringify(d)==JSON.stringify(walls[i]));        
            window.selectedWalls.push({pt1: pt1, pt2: pt2, wall: walls[i], tokenId: doorTokenId, drawIndex: drawIndex})
        
        }
        redraw_light_walls();
        redraw_drawn_light();
        redraw_light(true);
        sync_drawings();
        window.wallsBeingDragged = [];
    } else if($('#select-button').hasClass('button-enabled')){ //select all tokens
        e.preventDefault();
        select_all_tokens();
    } 
});
Mousetrap.bind('mod+d', function (e) {    
    e.preventDefault();
    const selectOnlyDeadTokens = true;
    select_all_tokens(selectOnlyDeadTokens);
});

Mousetrap.bind(['backspace', 'del'], function(e) {
    delete_selected_tokens();
    delete_selected_walls();
});
Mousetrap.bind('mod+z', function(e) {
    if($('input:focus').length ==0){
        e.preventDefault();
    }
    handle_undo();
});

Mousetrap.bind(']', function(e) {
    select_next_tab();
});
Mousetrap.bind('[', function(e) {
    select_prev_tab();
});

function handle_undo(){
    const buttonSelectedClasses = "button-enabled ddbc-tab-options__header-heading--is-active"

    if ($("#select-button").hasClass(buttonSelectedClasses)){
        undo_delete_tokens();
    }
    else if(($("#fog_button").hasClass(buttonSelectedClasses))){
        $("#fog_undo").click()
    }
    else if($("#draw_button").hasClass(buttonSelectedClasses)){
        $("#draw_undo").click()
    }
    else if($("#vision_button").hasClass(buttonSelectedClasses)){
        $("#light_undo").click()
    }
    else if(($("#text_button").hasClass(buttonSelectedClasses))){
        $("#text_undo").click()
    }
    else if(($("#wall_button").hasClass(buttonSelectedClasses))){
        $("#wall_undo").click()
    }
    else if(($("#elev_button").hasClass(buttonSelectedClasses))){
        $("#elev_undo").click()
    }

}
    
Mousetrap.bind('|', () => { //flip all selected tokens
    forSelTokens((token) => {
	token.flip()
	token.place_sync_persist();
    });
});
Mousetrap.bind('/', () => { 
    forSelTokens((token) => token.moveToBottom());
});
    Mousetrap.bind('\'', () => {
    forSelTokens((token) => token.moveToTop());        
});
let key_rotation_done;
let key_rotation_angle = 0;
function key_rotation(angle) {
    if (window.key_rotation_pause)
        return; //commit in progress, if we allow rotation during process it may remove the token from the map and cause errors
    if(key_rotation_done) {
        clearTimeout(key_rotation_done);
    } else {
        key_rotation_angle = 0;
        grouprotate_create();
    }
    const commitRotate = function(){
        clearTimeout(key_rotation_done);
        window.key_rotation_pause = true;
        key_rotation_done = null;
        grouprotate_commit(key_rotation_angle);
        draw_selected_token_bounding_box();	
    }
    key_rotation_done = setTimeout(commitRotate, 1000);

    $(document).off('pointerdown.commitRotate').one('pointerdown.commitRotate', function(){
        $(document).off('pointerdown.commitRotate');
        if(key_rotation_done == null)
            return;
        commitRotate()    
    })
    key_rotation_angle += (360 + angle) % 360;
    grouprotate_rotate(key_rotation_angle);
}

function rotate_by_gridtype() {
    return window.CURRENT_SCENE_DATA.gridType == '1' ? 45 : 30;
}
Mousetrap.bind('[', () => key_rotation(-rotate_by_gridtype()));
Mousetrap.bind(']', () => key_rotation(rotate_by_gridtype()));
Mousetrap.bind('shift+[', () => key_rotation(-10));
Mousetrap.bind('shift+]', () => key_rotation(10));
    
let rotationKeyPresses = [];

Mousetrap.bind(['shift+left', 'shift+up', 'shift+right', 'shift+down'], async (event) => {

    rotationKeyPresses.push(event.key)
    if (rotationKeyPresses.includes('ArrowDown') && rotationKeyPresses.includes('ArrowLeft')) {
        rotate_selected_tokens(45, true);
    } else if (rotationKeyPresses.includes('ArrowLeft') && rotationKeyPresses.includes('ArrowUp')) {
        rotate_selected_tokens(135, true);
    } else if (rotationKeyPresses.includes('ArrowUp') && rotationKeyPresses.includes('ArrowRight')) {
        rotate_selected_tokens(225, true);
    } else if (rotationKeyPresses.includes('ArrowRight') && rotationKeyPresses.includes('ArrowDown')) {
        rotate_selected_tokens(315, true);
    } else if (rotationKeyPresses.includes('ArrowDown')) {
        rotate_selected_tokens(0, true);
    } else if (rotationKeyPresses.includes('ArrowLeft')) {
        rotate_selected_tokens(90, true);
    } else if (rotationKeyPresses.includes('ArrowUp')) {
        rotate_selected_tokens(180, true);
    } else if (rotationKeyPresses.includes('ArrowRight')) {
        rotate_selected_tokens(270, true);
    }

    rotationKeyPresses = [];
});

}
/*
Adds num key dice rolls together or rolls them if auto roll is set
Will remove if ctrl/mod is held.
Simple 1d# rolls are grouped together.

Other rolls are added/subtracted individually such as 2d20kh1. As 4d20kh2 would not always produce the same result. 

To do: Support grouping semi-simple rolls together such as 2d4+4 -> 4d4+8 instead of 2d4+4+2d4+4. 
Adjusting this from regex adjusting a string to roll groupings in json or an array then building the formula would probably make this easier. 
*/
function hotkeyDice(nthDice) {


    const rollSetting = get_avtt_setting_value('quickRoll')["customDieRoll" + nthDice];
    const autoRoll = get_avtt_setting_value('quickRoll')['autoRoll'];

    if (autoRoll == true) {
        const rollData = DiceRoll.fromSlashCommand(`/r ${rollSetting}`);
        window.diceRoller.roll(rollData);
    }
    else {
        simpleDice = ['1d4', '1d6', '1d8', '1d100', '1d10', '1d12', '1d20'];

        if (shiftHeld) {
            if (window.numpadRollFormula === undefined) {
                window.numpadRollFormula = ``;
            }
            window.numpadRollFormula = window.numpadRollFormula.replace(diceRollCommandRegex, "").match(allowedExpressionCharactersRegex)?.[0]

            if (simpleDice.includes(rollSetting)) {
                const rollRegex = new RegExp(`([+-][\\d]+)?(${rollSetting.replace('1d', 'd')}($|[+-]))`, "gi");
                if (window.numpadRollFormula.match(rollRegex) != null) {
                    window.numpadRollFormula = window.numpadRollFormula.replace(rollRegex, function (m, m1, m2, m3) {
                        const newAmount = parseInt(m1) - 1;
                        if (newAmount != 0) {
                            return `${newAmount > 0 ? `+${newAmount}` : `${newAmount}`}${m2}`;
                        }
                        else {
                            return m3;
                        }
                    })
                }
                else {
                    window.numpadRollFormula = `${window.numpadRollFormula}-${rollSetting}`
                }
            }
            else {
                const rollRegex = new RegExp(`(\\+${rollSetting.replace(/\+/gi, '\\+')})($|[+-])`, "i");

                if (window.numpadRollFormula.match(rollRegex) != null) {
                    window.numpadRollFormula = window.numpadRollFormula.replace(rollRegex, function (m, m1, m2) {
                        return m2;
                    })
                }
                else {
                    window.numpadRollFormula = `${window.numpadRollFormula}-${rollSetting}`
                }
            }
        }
        else {
            if (window.numpadRollFormula === undefined) {
                window.numpadRollFormula = ``;
            }
            window.numpadRollFormula = window.numpadRollFormula.replace(diceRollCommandRegex, "").match(allowedExpressionCharactersRegex)?.[0]

            if (simpleDice.includes(rollSetting)) {
                const rollRegex = new RegExp(`([+-][\\d]+)?(${rollSetting.replace('1d', 'd')}($|[+-]))`, "gi");
                if (window.numpadRollFormula.match(rollRegex) != null) {
                    window.numpadRollFormula = window.numpadRollFormula.replace(rollRegex, function (m, m1, m2, m3) {
                        const newAmount = parseInt(m1) + 1;
                        if (newAmount != 0) {
                            return `${newAmount > 0 ? `+${newAmount}` : `${newAmount}`}${m2}`;
                        }
                        else {
                            return m3;
                        }
                    })
                }
                else {
                    window.numpadRollFormula = `${window.numpadRollFormula}+${rollSetting}`

                }
            }
            else {
                const rollRegex = new RegExp(`(\\-${rollSetting.replace(/\+/gi, '\\+')})($|[+-])`, "i");

                if (window.numpadRollFormula.match(rollRegex) != null) {
                    window.numpadRollFormula = window.numpadRollFormula.replace(rollRegex, function (m, m1, m2) {
                        return m2;
                    });
                }
                else {
                    window.numpadRollFormula = `${window.numpadRollFormula}+${rollSetting}`
                }
            }
        }

        updateDisplayedDiceFormula();
    }


}

function updateDisplayedDiceFormula() {

    let wrapper = $('#displayedDiceFormula')
    if ($('#displayedDiceFormula').length == 0) {
        wrapper = $(`<div id='displayedDiceFormula'>Number key Formula to Roll:<span class='rollFormula'></span></div>`)
        const exitButton = $(`<button id='displayedDiceFormulaExit'>X</button>`);
        exitButton.off('click.exitNumDice').on('click.exitNumDice', function () {
            wrapper.remove();
            delete window.numpadRollFormulaMod;
            delete window.numpadRollFormula
        })
        wrapper.append(exitButton);
        $('#VTTWRAPPER').append(wrapper);
    }
    if (window.numpadRollFormulaMod == undefined)
        window.numpadRollFormulaMod = 0;
    let displayMod = window.numpadRollFormulaMod
    if (displayMod == 0)
        displayMod = '';
    const action = window.numpadRollFormula.replace(diceRollCommandRegex, "").replace(allowedExpressionCharactersRegex, "");
    const expression = window.numpadRollFormula.replace(diceRollCommandRegex, "").match(allowedExpressionCharactersRegex)?.[0].replace(/\s*([+-])\s*|\s+$/gi, '$1');

    const displayText = `${expression}${window.numpadRollFormulaMod > 0 ? `+${window.numpadRollFormulaMod}` : window.numpadRollFormulaMod == 0 ? '' : `${window.numpadRollFormulaMod}`} ${action}`
    if (displayText == '')
        $('#displayedDiceFormulaExit').click();
    else
        wrapper.find('.rollFormula').text(`${displayText.replace(/^\+/, '')}`)
}
function hide_scrollbar() {
    if (!document.getElementById(sb_scroll_style)) {
        const style = document.createElement("style");
        style.id = sb_scroll_style
        style.textContent = `
            body::-webkit-scrollbar {
                width: 0px !important;
                height: 0px !important;
            }
            body::-webkit-scrollbar-track {
                background: transparent !important;
            }
            body::-webkit-scrollbar-thumb {
                background-color: transparent !important;
                border-radius: 6px !important;
                border: none !important;
            }
            body::-webkit-scrollbar-corner {
                background: transparent !important;
            }
            .sidebar__pane-content {
                box-shadow: none !important;
            }
            html {
                scrollbar-width: none !important;
            }
        `;
        document.head.appendChild(style);
    }
}
function allow_scrollbar() {
    e = document.getElementById(sb_scroll_style);
    if (e) e.remove();
}
function hide_or_unhide_scrollbar() {
    if (get_avtt_setting_value("alwaysHideScrollbar")) {
        hide_scrollbar();
    } else {
        allow_scrollbar();
    }
}
function unhide_interface() {
    if ($('#hide_interface_button').hasClass('unhidden')) {
        $('#hide_interface_button').hide().removeClass('unhidden');
        $('.hideable').show();
        $(".dice-toolbar").css({ 'visibility': '', 'pointer-events': '' });
        hide_or_unhide_scrollbar()
    } else {
        if ($('#hide_rightpanel').hasClass('point-right')) {
            $('#hide_rightpanel').click();
        }
        if (is_characters_page()) {
            hide_player_sheet();
        }
        $(".dice-toolbar").css({ 'visibility': 'hidden', 'pointer-events': 'none' });
        $('#hide_interface_button').show().addClass('unhidden');
        $('.hideable').hide();
        hide_scrollbar();
    }
}
function avttIsFilePickerVisible() {
    const picker = document.getElementById("avtt-file-picker");
    if (!picker) {
        return false;
    }
    return $(picker).is(":visible");
}

function avttShouldBypassFilePickerHotkey(targetElement) {
    const picker = document.getElementById("avtt-file-picker");
    if (!picker) {
        return false;
    }
    let element = null;
    if (targetElement && picker.contains(targetElement)) {
        element = targetElement;
    } else if (document.activeElement && picker.contains(document.activeElement)) {
        element = document.activeElement;
    }
    if (!element) {
        return false;
    }

    const tagName = String(element.tagName || "").toLowerCase();
    if (tagName === "input" || tagName === "textarea") {
        return true;
    }
    return Boolean(element.isContentEditable);
}

function avttHandleFilePickerCut(e) {
    if (!avttIsFilePickerVisible()) {
        return false;
    }
    if (avttShouldBypassFilePickerHotkey(e?.target)) {
        return false;
    }
    if (typeof window.avttCutSelectedFiles === "function") {
        const didCut = window.avttCutSelectedFiles();
        if (didCut) {
            e?.preventDefault?.();
            return true;
        }
    }
    return false;
}

async function avttHandleFilePickerPaste(e) {
    if (!avttIsFilePickerVisible()) {
        return false;
    }
    if (avttShouldBypassFilePickerHotkey(e?.target)) {
        return false;
    }
    if (typeof window.avttPasteFiles === "function") {
        try {
            const didPaste = await window.avttPasteFiles();
            if (didPaste) {
                e?.preventDefault?.();
                return true;
            }
        } catch (error) {
            console.error("Failed to paste files from file picker clipboard", error);
        }
    }
    return false;
}


function pcTemplateFocusTarget(sheetEl) {
    const targets = [];
    sheetEl.querySelectorAll('td, th, [contenteditable]:not(a)').forEach((el) => {
        if (el.classList.contains('table-row-drag-handle') || el.classList.contains('header-spacer') || el.classList.contains('add-table-row')) {
            return;
        }
        if (el.offsetParent === null) {
            return; 
        }
        if (!el.isContentEditable) {
            return;
        }
        if (el.matches('td, th')) {
            targets.push(el);
        } else {
            if (el.closest('td, th')) {
                return; 
            }
            targets.push(el);
        }
    });
    return targets;
}

function placeCaretAtStart(el) {
    if (typeof el.focus === 'function') {
        el.focus();
    }
    const ownerDocument = el.ownerDocument || document;
    const ownerWindow = ownerDocument.defaultView || window;
    const range = ownerDocument.createRange();
    range.setStart(el, 0);
    range.collapse(true);
    const selection = ownerWindow.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
}

function pcTemplateTabKey(e) {
    if (e.key !== 'Tab') {
        return;
    }
    const ownerDocument = e.target?.ownerDocument || document;
    const ownerWindow = ownerDocument.defaultView || window;
    const selection = ownerWindow.getSelection();
    if (!selection || selection.rangeCount === 0) {
        return;
    }
    let anchorEl = selection.anchorNode;
    if (anchorEl && anchorEl.nodeType === Node.TEXT_NODE) {
        anchorEl = anchorEl.parentElement;
    }
    if (!anchorEl) {
        return;
    }
    const sheet = anchorEl.closest('.dnd-sheet');
    if (!sheet) {
        return; // not inside a stat sheet, let default Tab behavior happen
    }
    const current = anchorEl.closest('td, th') || anchorEl.closest('[contenteditable]:not(a)');
    if (!current) {
        return;
    }
    const targets = pcTemplateFocusTarget(sheet);
    const currentIndex = targets.indexOf(current);
    if (currentIndex === -1) {
        return;
    }
    const nextIndex = (currentIndex + (e.shiftKey ? -1 : 1) + targets.length) % targets.length;
    e.preventDefault();
    placeCaretAtStart(targets[nextIndex]);
}
