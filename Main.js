/**
 * Before the page refreshes perform the innards
 * @param {Event} event
 */
window.onbeforeunload = function(event)
{
	if (is_abovevtt_page()) {
		tabCommunicationChannel.postMessage({
      		msgType: 'removeObserver'
    	})
		noisy_log("refreshing page, storing zoom first");
		add_zoom_to_storage();
		window.PeerManager.send(PeerEvent.goodbye());

	}
};

function getGameLogButton() {
	let btn = $("div.ct-character-header__group--game-log.ct-character-header__group--game-log-last, [data-original-title='Game Log'] button, button[class*='-gamelog-button'], div[class*='campaignButtonGroup'][class*='GameLogButton'], [aria-roledescription='Game Log'][role='button']");
	if(btn.length === 0){
		// Fallback SVG selector
		btn = $(`[d='M243.9 7.7c-12.4-7-27.6-6.9-39.9 .3L19.8 115.6C7.5 122.8 0 135.9 0 150.1V366.6c0 14.5 7.8 27.8 20.5 34.9l184 103c12.1 6.8 26.9 6.8 39.1 0l184-103c12.6-7.1 20.5-20.4 20.5-34.9V146.8c0-14.4-7.7-27.7-20.3-34.8L243.9 7.7zM71.8 140.8L224.2 51.7l152 86.2L223.8 228.2l-152-87.4zM48 182.4l152 87.4V447.1L48 361.9V182.4zM248 447.1V269.7l152-90.1V361.9L248 447.1z']`).closest('[role="button"]');
	}
	if(btn.length === 0){
		btn = $(`[d="M213.3 128H416V64L213.3 64l-32 32 32 32zM190.6 41.4c6-6 14.1-9.4 22.6-9.4H416c17.7 0 32 14.3 32 32v64c0 17.7-14.3 32-32 32H213.3c-8.5 0-16.6-3.4-22.6-9.4l-43.3-43.3c-6.2-6.2-6.2-16.4 0-22.6l43.3-43.3zM64 128a32 32 0 1 1 0-64 32 32 0 1 1 0 64zm0 160a32 32 0 1 1 0-64 32 32 0 1 1 0 64zM32 416a32 32 0 1 1 64 0 32 32 0 1 1 -64 0zm181.3 32H416V384H213.3l-32 32 32 32zm-22.6-86.6c6-6 14.1-9.4 22.6-9.4H416c17.7 0 32 14.3 32 32v64c0 17.7-14.3 32-32 32H213.3c-8.5 0-16.6-3.4-22.6-9.4l-43.3-43.3c-6.2-6.2-6.2-16.4 0-22.6l43.3-43.3zM181.3 256l32 32H480V224l-266.7 0-32 32zm-33.9-11.3l43.3-43.3c6-6 14.1-9.4 22.6-9.4H480c17.7 0 32 14.3 32 32v64c0 17.7-14.3 32-32 32H213.3c-8.5 0-16.6-3.4-22.6-9.4l-43.3-43.3c-6.2-6.2-6.2-16.4 0-22.6z]`).closest('[role="button"]');
	}
	return btn;
}

const DISCORD_LINK_MAP = {
  'https://cdn.discordapp.com/attachments/1083353621778923581/1110550133134852206/lightbulb.png': 'lightbulb',
  'https://cdn.discordapp.com/attachments/1083353621778923581/1083353624891105290/star.png': 'https://drive.google.com/uc?id=1F868fVhQnzFALTcnEIXUDeAl3UKZccKA',
  'https://cdn.discordapp.com/attachments/1083353621778923581/1083353624652038215/skull.png': 'https://drive.google.com/uc?id=1of0nmVMh8rnt9pz6iri9gtq-mCQmgCWA',
  'https://cdn.discordapp.com/attachments/1083353621778923581/1083353625113399376/mappin.png': 'https://drive.google.com/uc?id=1excaNtaLfn_Hj5EHuH-h8iimpzC36i0M',
  'https://cdn.discordapp.com/attachments/1083353621778923581/1148091041589756005/flame1.gif': 'https://drive.google.com/uc?id=1eWHXQsHloLuocYOuHnvvd0zymZQMH7sm',
  'https://www.googleapis.com/drive/v3/files/1_QnkvmGct2dzeu-pBO9ofT-828pWvCcn?alt=media&key=AIzaSyBcA_C2gXjTueKJY2iPbQbDvkZWrTzvs5I': 'lightbulb'
};
function update_old_discord_link(link) {
  return DISCORD_LINK_MAP[link] || link;
}

/** Parses the given URL for GoogleDrive or Dropbox semantics and returns an updated URL.
 * @param {String} url to parse
 * @return {String} a sanitized and possibly modified url to help with loading maps */
const GOOGLE_DRIVE_ID_REGEX = /id=([a-zA-Z0-9_-]+)/;


/**
 * Generates a random integer number between min and max.
 * @param {Number} min lower boundary (including)
 * @param {Number} max upper boundary (excluding)
 * @returns Number
 */
function getRandomInt(min, max) {
	min = Math.ceil(min);
	max = Math.floor(max);
	return Math.floor(Math.random() * (max - min)) + min;
}

/**
 * Constrains a given number between a minimum and maximum value.
 * @param {Number} Number a given value
 * @param {Number} min lower boundary (including)
 * @param {Number} max upper boundary (including)
 * @returns Number
 */
function clamp (number, min, max) {
	return Math.min(Math.max(number, min), max)
}

/**
 * Extracts a YouTube VideoID from a given URL.
 * Returns false if no ID vas found.
 * @param {String} url Youtube video URL
 * @returns String | false
 */
const YT_REGEX = /^.*((youtu.be\/)|(v\/)|(\/u\/\w\/)|(embed\/)|(watch\?))\??v?=?([^#&?]*).*/;
function youtube_parser(url) {
	const match = url.match(YT_REGEX);
	return (match && match[7].length == 11) ? match[7] : false;
}

/**
 * Check is a given URL is valid
 * @param {string} value any URL
 * @returns boolean
 */
const URL_VALIDATION_REGEX = /^(?:(?:(?:https?|ftp):)?\/\/)(?:\S+(?::\S*)?@)?(?:(?!(?:10|127)(?:\.\d{1,3}){3})(?!(?:169\.254|192\.168)(?:\.\d{1,3}){2})(?!172\.(?:1[6-9]|2\d|3[0-1])(?:\.\d{1,3}){2})(?:[1-9]\d?|1\d\d|2[01]\d|22[0-3])(?:\.(?:1?\d{1,2}|2[0-4]\d|25[0-5])){2}(?:\.(?:[1-9]\d?|1\d\d|2[0-4]\d|25[0-4]))|(?:(?:[a-z\u00a1-\uffff0-9]-*)*[a-z\u00a1-\uffff0-9]+)(?:\.(?:[a-z\u00a1-\uffff0-9]-*)*[a-z\u00a1-\uffff0-9]+)*(?:\.(?:[a-z\u00a1-\uffff]{2,})))(?::\d{2,5})?(?:[/?#]\S*)?$/i;
function validateUrl(value) {
  return URL_VALIDATION_REGEX.test(value);
}

const MAX_ZOOM = 5
const MIN_ZOOM = 0.001


const debounce_scroll_event = mydebounce(function(){
		setTimeout(function(){
			$(window).off('scroll.projectorMode').on("scroll.projectorMode", projector_scroll_event);
		}, 200)	
}, 200)

const debounce_font_change = mydebounce(function(){
	$('#VTTWRAPPER').css({"--font-size-zoom": Math.max(12 * Math.max((3 - window.ZOOM), 0), 8.5) + "px"})
}, 25);

const throttleRedrawAfterZoom = throttle((sceneContainer = $('#scene_map_container')) => {
	sceneContainer.css('will-change','');
	sceneContainer[0].offsetHeight; // triggers reloading image at new scale after will-change is removed

}, 150)

function update_token_drag_handles() {
	forSelTokens((token, id) => {
		const sceneToken = $(`div.token[data-id='${id}']`);
		sceneToken.toggleClass('token-small-drag-target', token.options.size * window.ZOOM < 6);
	})
}
/**
 * Changes the zoom level.
 * @param {Number} newZoom new zoom value
 * @param {Number} x zoom center horizontal
 * @param {Number} y zoom center vertical
 */
function change_zoom(newZoom, x, y, reset = false) {
	console.group("change_zoom")
	noisy_log("zoom", newZoom, x , y)
	const zoomingIn = newZoom > window.ZOOM;
	const sceneContainer = $('#scene_map_container');
	sceneContainer.css('will-change','transform');
						
	let zoomCenterX = x || $(window).width() / 2
	let zoomCenterY = y || $(window).height() / 2
	// window.VTTMargin is the size of the black area to the left and top of the map
	let centerX = Math.round((($(window).scrollLeft() + zoomCenterX) - window.VTTMargin) * (1.0 / window.ZOOM));
	let centerY = Math.round((($(window).scrollTop() + zoomCenterY) - window.VTTMargin) * (1.0 / window.ZOOM));
	window.ZOOM = newZoom;
	let pageX = Math.round(centerX * window.ZOOM - zoomCenterX) + window.VTTMargin;
	let pageY = Math.round(centerY * window.ZOOM - zoomCenterY) + window.VTTMargin;

	if($('#projector_zoom_lock.enabled > [class*="is-active"]').length>0 && window.DM)
		$(window).off('scroll.projectorMode')
	
    if(!window.WIZARDING)
		draw_svg_grid(); // scale grid so lines are always visible


	$('#VTTWRAPPER').css({
		"--window-zoom": window.ZOOM,
	})
	debounce_font_change();	
	set_default_vttwrapper_size();
	requestAnimationFrame(update_token_drag_handles);
	if(reset != true){
		$(window).scrollLeft(pageX);
		$(window).scrollTop(pageY);	
	}
	else {
		//this was changed from scrollIntoView to calculate the center and scrollTo as if loaded in an iframe it would scroll the parent window in firefox
		const sceneMap = $("#scene_map")[0];
		if(!sceneMap){
			noisy_log(0, "sceneMap not found, skipping zoom reset");
			console.groupEnd();
			return;
		}
		const rect = sceneMap.getBoundingClientRect();
		const sceneMapCenterX = Math.round(rect.left + rect.width / 2 + window.scrollX);
		const sceneMapCenterY = Math.round(rect.top + rect.height / 2 + window.scrollY);
		let scrollX = Math.max(0, sceneMapCenterX - Math.round(window.innerWidth / 2));
		const scrollY = Math.max(0, sceneMapCenterY - Math.round(window.innerHeight / 2));
		if ($('#hide_rightpanel').hasClass('point-right') && $('.ct-sidebar.ct-sidebar--hidden').length == 0)
			scrollX += get_sidebar_width() / 2 // offset by half the sidebar width so the scene centers in the visible area
		window.scrollTo({ left: scrollX, top: scrollY, behavior: 'auto' });			
	}

	$(".peerCursorPosition").css("transform", "scale(" + 1/window.ZOOM + ")");
	if($('#projector_zoom_lock.enabled > [class*="is-active"]').length>0 && window.DM)
		debounce_scroll_event()

	if(zoomingIn){
		//we can fully reset this as we don't lose parts of the map as we zoom in
		clearTimeout(window.redrawAfterZoom);
		window.redrawAfterZoom = setTimeout(()=>{
			sceneContainer.css('will-change','');
			sceneContainer[0].offsetHeight; // triggers reloading image at new scale after will-change is removed
		}, 500)
	}else{
		// we only throttle this so that as we zoom out, unloaded sections of the map off screen still load
		throttleRedrawAfterZoom(sceneContainer);
	}

	console.groupEnd()
}

/**
* Adds the current zoom level and scrollLeft, scrollTop offsets to local storage along with the title of the scene.
*/
function add_zoom_to_storage() {
	console.group("add_zoom_to_storage");
	noisy_log("storing zoom");

	const currentDate = Date.now();
	const zooms = JSON.parse(localStorage.getItem('zoom'))?.filter(z=> !z.title && z.expiryDate != undefined && z.expiryDate>currentDate) || []; // filter out old data that used to be based on scene title rather then id and remove older data to prevent long term storage issues
	const centerView = center_of_view(); 
	const sidebarSize = ($('#hide_rightpanel.point-right').length>0 ? get_sidebar_width() : 0);
	const saved = zooms.find(zoom => zoom.id === window.CURRENT_SCENE_DATA.id);
	if (saved != undefined) {
		saved.zoom = window.ZOOM;
		saved.leftOffset = window.scrollX + window.innerWidth/2 - sidebarSize/2;
		saved.topOffset = window.scrollY + window.innerHeight/2;
		saved.expiryDate = currentDate + (30 * 24 * 60 * 60 * 1000) ;
	}
	else{
		// zoom doesn't exist
		zooms.push({
			"zoom":window.ZOOM,
			"leftOffset": window.scrollX + window.innerWidth/2 - sidebarSize/2,
			"topOffset": window.scrollY + window.innerHeight/2,
			"id": window.CURRENT_SCENE_DATA.id,
			"expiryDate": currentDate + (30 * 24 * 60 * 60 * 1000) // 30 days from now
		});
	}
	localStorage.setItem('zoom', JSON.stringify(zooms));
	

	console.groupEnd("add_zoom_to_storage")
}

/**
* Sets default values for VTTWRAPPER and black_layer based off zoom.
*/
function set_default_vttwrapper_size() {
	const black_layer = $("#black_layer");
	const sceneMapSize = getSceneMapSize();
	const w = sceneMapSize.sceneWidth * window.ZOOM * window.CURRENT_SCENE_DATA.scale_factor;
	const h = sceneMapSize.sceneHeight * window.ZOOM * window.CURRENT_SCENE_DATA.scale_factor;
	black_layer.width(w + 2000 + window.VTTMargin);
	black_layer.height(h + 2000 + window.VTTMargin);

}

/**
 * Removes the zoom for the current scene from local storage, applied when user click "fit zoom" button.
 */
function remove_zoom_from_storage(sceneId = window.CURRENT_SCENE_DATA.id) {
	const currentDate = Date.now();
	const zooms = JSON.parse(localStorage.getItem('zoom'))?.filter(z=> !z.title && z.expiryDate != undefined && z.expiryDate>currentDate) || [];
	const zoomIndex = zooms.findIndex(zoom => zoom.id === sceneId);
	if (zoomIndex !== -1) {
		noisy_log("removing zoom from storage", zooms[zoomIndex]);
		zooms.splice(zoomIndex, 1);
	}
	localStorage.setItem('zoom', JSON.stringify(zooms));
}

/**
* Retrieves the zoom and scroll position from local storage using the scene title, will call reset_zoom if not found.
*/
function apply_zoom_from_storage() {
	console.group("apply_zoom_from_storage");
	const sidebarSize = ($('#hide_rightpanel.point-right').length>0 ? get_sidebar_width() : 0);
	let initial_x = isNaN(parseInt(window.CURRENT_SCENE_DATA.initial_x)) ? undefined : window.CURRENT_SCENE_DATA.initial_x - window.innerWidth/2 + sidebarSize/2;
	let initial_y =  isNaN(parseInt(window.CURRENT_SCENE_DATA.initial_y)) ? undefined : window.CURRENT_SCENE_DATA.initial_y - window.innerHeight/2;
	let initial_zoom =  isNaN(parseInt(window.CURRENT_SCENE_DATA.initial_zoom)) ? undefined : window.CURRENT_SCENE_DATA.initial_zoom;

	if(initial_zoom != undefined){
		change_zoom(initial_zoom)
		if(initial_x != undefined && initial_y != undefined)
			window.scrollTo(initial_x, initial_y)
	}
	else{
		const zoomState = localStorage.getItem("zoom");
		if (zoomState != null) {
			const currentDate = Date.now();
			const zooms = JSON.parse(zoomState)?.filter(z => !z.title && z.expiryDate != undefined && z.expiryDate>currentDate) || [];
			const zoomIndex = zooms.findIndex(zoom => zoom.id === window.CURRENT_SCENE_DATA.id);
			if(zoomIndex !== -1) {
				noisy_log("restoring zoom level", zooms[zoomIndex]);
				change_zoom(zooms[zoomIndex].zoom)

				if(initial_x != undefined && initial_y != undefined)
					window.scrollTo(initial_x, initial_y)
				else
					window.scrollTo(zooms[zoomIndex].leftOffset - window.innerWidth/2 + sidebarSize/2, zooms[zoomIndex].topOffset - window.innerHeight/2)
			}
			else{
				// Zooms in storage but not for this scene
				noisy_log("scene does not have a zoom stored")
				reset_zoom()
				if(initial_x != undefined && initial_y != undefined)
					window.scrollTo(initial_x, initial_y)
			}
		}
		else{
			// no zooms in storage
			noisy_log("no zooms in storage")
			reset_zoom()
			if(initial_x != undefined && initial_y != undefined)
				window.scrollTo(initial_x, initial_y)
		}
	}


	
	console.groupEnd()
}


//encapsulate
const throttledZoom = function(){
	let zoomBusy = false;
	let zoomQ = [];
	let lastZoom;
	function applyOrDone() {
		if(zoomQ.length) { //add all the queue events together based on current zoom
			let z = window.ZOOM;
			let zoomX, zoomY;
			let doit = false;
			if(zoomQ.length) {
				while(zoomQ.length) {
					let e = zoomQ.shift(); //was: pop(0) -- not a thing
					z = ((e[1] === 0) ? z * e[0] : e[0]) + e[2];
					zoomX = e[3];
					zoomY = e[4];
				}
				z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
				if(z != window.ZOOM) doit = true;
			}
			if(doit && lastZoom && Date.now() - lastZoom < 2) {
				//throttle by time
				setTimeout(() => {
					change_zoom(z, zoomX, zoomY);
					lastZoom = Date.now();
					requestAnimationFrame(applyOrDone)
				}, 1);
			} else {
				if(doit) {
					change_zoom(z, zoomX, zoomY);
					lastZoom = Date.now();
				}
				requestAnimationFrame(applyOrDone);
			} 
		} else {
			zoomBusy = false;
		}
	}

	//each zoom event [amt, typ, off, x, y] typ = 0(relative) 1(absolute) 2(offset)
	//keep a queue - which can mostly be squashed except for some offset events
	function throttledZoom(amount, typeFlag, zx, zy)  {
		if(typeFlag === 2) {
			if(zoomQ.length === 0) {
				zoomQ = [[1.0,0,amount,zx,zy]];				
			} else {
				let last = zoomQ[zoomQ.length-1];
				if(last[1] === 0) {
					last[2] = amount;
				} else { //last[1] == 1
					last[0] += amount;
				}
			}
		} else if(zoomQ.length == 0 || typeFlag === 1) {
			zoomQ = [[amount,typeFlag, 0, zx, zy]];
		} else { //relative
			let last = zoomQ[zoomQ.length-1];
			if(last[2] === 0) { //no offset
				last[0] = last[0] * amount;
			} else { //complex case where we need sequence
				zoomQ.push([amount,typeFlag, 0, zx, zy]);
			}
		}
		if(!zoomBusy) {
			zoomBusy = true;
			requestAnimationFrame(applyOrDone);
		}
	}
	return throttledZoom;}();

/**
* Gets the zoom values that will fit the map to the viewport
* @return {Number}
*/
function get_reset_zoom() {
	const w = $(window);
	const scene_map = $("#scene_map");
	const sf = window.CURRENT_SCENE_DATA.scale_factor;
	const sidebar_open = ($('#hide_rightpanel').hasClass('point-right') && $('.ct-sidebar.ct-sidebar--hidden').length == 0) ? get_sidebar_width() : 0;
	const wH = w.height();
	const mH = scene_map.height()*sf;
	const wW = w.width()-sidebar_open;
	const mW = scene_map.width()*sf;

	noisy_log(wH, mH, wW, mW);
	return Math.min((wH / mH), (wW / mW));
}

/**
* Entrypoint for user clicking the fit map button.
* Will remove local storage state as by default this function is called when no state is found.
*/
function reset_zoom() {
	console.group("reset_zoom");
	noisy_log("zooming on centre of map");
	// change_zoom is great for mouse zooming, but tricky when just hitting the centre of the map
	// so don't give it any x/y and just use the scrollIntoView center instead
	change_zoom(get_reset_zoom(), undefined, undefined, true);


	// Don't store any zoom for this scene as we default to map fit on load
	remove_zoom_from_storage();
	console.groupEnd();
}

/**
 * Extracts the character ID from a given URL.
 * Returns -1 if no ID is found.
 * @param {String} sheet_url a DDB character URL
 * @returns string | -1
 */
function getPlayerIDFromSheet(sheet_url) {
	let playerID = -1;
	if(sheet_url) {
		let urlSplit = sheet_url.split("/");
		if(urlSplit.length > 0) {
			playerID = urlSplit[urlSplit.length - 1].split('?')[0];
		}
	}
	return playerID;
}

window.YTTIMEOUT = null;

/**
 * Shows an error message when a map_load_error event occurs.
 * @param {Event} e event object
 */
function map_load_error_cb(e) {
	console.log(e);
	let src = e.currentTarget.getAttribute("src");
	$('#loadingStyles').remove();
	console.error("map_load_error_cb src", src, e);
	if (typeof src === "string") {
		if (src.includes("drive.google")) {
			showGoogleDriveWarning();
		}
		else {
			let mapUrl = window.CURRENT_SCENE_DATA?.map || '';
			let spoilerWarning = !window.DM ? '<br><b>Spoiler warning:</b> clicking this link may reveal the scene image if it is only failing to load in AboveVTT.<br>' : '';
			let openLink = mapUrl ? `${spoilerWarning}<br><a target="_blank" href="${mapUrl}">Open map image in new tab</a>` : '';
			showErrorMessage("Map could not be loaded.", `<p>Possible issues:</p>• The map URL may be blank or invalid<br>• If using a video map ensure the "video map" toggle is enabled<br>• The file may not be publicly accessible (check share settings on the host)<br>• The host may have rate limits or has removed the file<br>• An adblocker, VPN, or content filter may be blocking the image host${openLink}`);
		}
	}
	delete window.LOADING;
	remove_loading_overlay();
	$('.import-loading-indicator').remove();
	window.MB.loadNextScene();
	console.groupEnd();
}

/**
 * The first time we load, an overlay is shown to mask all the window modifications we do.
 * This removes it. See `Load.js` for the injection of the overlay.
 */
function remove_loading_overlay() {
	console.debug("remove_loading_overlay")
	$("#loading_overlay").animate({ "opacity": 0 }, 1000, function() {
		$("#loading_overlay").hide();
	});
	//convenient here to make the export before things get started and it's distracting
	checkForExportRemind();
}

/**
 * Creates a new map for DM & Players.
 * Both DM and players use this when you're in the cloud.
 * @param {String} url the URL to the map
 * @param {Boolean} is_video flag for animated maps
 * @param {Number} width of the map
 * @param {Number} height of the map
 * @param {Function} callback trigged after map is loaded
 */
async function load_scenemap(url, is_video = false, width = null, height = null, UVTTFile = false, callback = null, showMapLoading = true, urlAlreadyResolved = false) {
	clearInterval(window.YTINTERVAL);
	$("#scene_map_container").toggleClass('map-loading', showMapLoading);

	$("[id='scene_map']").remove();

	if (window.YTTIMEOUT != null) {
		clearTimeout(window.YTTIMEOUT);
		window.YTTIMEOUT = null;
	}
	$("#youtube_controls_button").css('visibility', 'hidden');

	if (url.includes("youtube.com") || url.includes("youtu.be")) {
		$("#youtube_controls_button").css('visibility', '');
		$("#scene_map_container").toggleClass('video', true);
		if (width == null) {
			width = 1920;
			height = 1080;
		}

		let newmap = $('<div style="width:' + width + 'px;height:' + height + 'px;position:absolute;top:0;left:0;z-index:10" id="scene_map" />');
		$("#map_items").append(newmap);
		videoid = youtube_parser(url);
		window.YTPLAYER = new YT.Player('scene_map', {
			width: width,
			height: height,
			videoId: videoid,
			playerVars: { 'autoplay': 0, 'controls': 1, 'rel': 0 },
			host: 'https://www.youtube-nocookie.com',
			events: {
				'onStateChange': function(event) {  
					if (event.data == 0) window.YTPLAYER.seekTo(0); 
				},
				'onReady': function(e) { 
					let ytvolume=window.MIXER?.state()?.animatedMap?.volume != undefined ? window.MIXER?.state()?.animatedMap?.volume : $("#youtube_volume").val();
					if(ytvolume)
						e.target.setVolume(ytvolume); 
					else
						e.target.setVolume(25);
					e.target.playVideo();

	        		const loopTime = window.YTPLAYER.playerInfo.duration - 0.15;

					window.YTINTERVAL = setInterval(function (){
						const current_time = window.YTPLAYER.getCurrentTime();
						if (current_time > loopTime) {
								window.YTPLAYER.seekTo(0);
								window.YTPLAYER.playVideo();
						}
					}, 10);
				}			
			}
		});



		callback();
		$("#scene_map_container").toggleClass('map-loading', false);
	}
	else if (is_video === "0" || !is_video) {
		$("#scene_map_container").toggleClass('video', false);

		let newmap;
		if(!urlAlreadyResolved){
			if(url.startsWith('above-bucket-not-a-url')){
				url = await getAvttStorageUrl(url, true);
			}
			else{
				url = await getGoogleDriveAPILink(url)
			}
		}
		newmap = $(`<img id='scene_map' src='${url}' style='position:absolute;top:0;left:0;z-index:10'>`);
		

		if(UVTTFile && width != null){			
			newmap.width(width);
			newmap.height(height);		
		}


		newmap.on("error", map_load_error_cb);

		newmap.on("load", () => {
			$("#scene_map_container").toggleClass('map-loading', false);
		});
		if (callback != null) {
			newmap.on("load", callback);
		}
		$("#map_items").append(newmap);


	}
	else {
		noisy_log("LOAD MAP " + width + " " + height);
		$("#scene_map_container").toggleClass('video', true);
		let newmapSize = 'width: 100vw; height: 100vh;';
		if (width != null) {
			newmapSize = 'width: ' + width + 'px; height: ' + height + 'px;';
		}
		let videoVolume = window.MIXER?.state()?.animatedMap?.volume != undefined ? window.MIXER?.state()?.animatedMap?.volume : $("#youtube_volume").val() != undefined ? $("#youtube_volume").val() : 0.25;
		
		
		videoVolume = videoVolume * $("#master-volume input").val();
		
		if(url.includes('google')){
			if (url.startsWith("https://drive.google.com") && url.indexOf("uc?id=") < 0 && url.indexOf("thumbnail?id=") < 0 ) {
				const parsed = 'https://drive.google.com/uc?id=' + url.split('/')[5];
				const fileid = parsed.split('=')[1];
				url = `https://www.googleapis.com/drive/v3/files/${fileid}?alt=media&key=AIzaSyBcA_C2gXjTueKJY2iPbQbDvkZWrTzvs5I`;     
			} 
			else if (url.startsWith("https://drive.google.com") && url.indexOf("uc?id=") > -1) {
				const fileid = url.split('=')[1];
				url = `https://www.googleapis.com/drive/v3/files/${fileid}?alt=media&key=AIzaSyBcA_C2gXjTueKJY2iPbQbDvkZWrTzvs5I`;   
			}
			else if (url.startsWith("https://drive.google.com") && url.indexOf("thumbnail?id=") > -1) {
				const fileid = url.split('=')[1].split('&')[0];
				url = `https://www.googleapis.com/drive/v3/files/${fileid}?alt=media&key=AIzaSyBcA_C2gXjTueKJY2iPbQbDvkZWrTzvs5I`;   
			}
		}
		else if(url.includes('onedrive')){
	    	url = url.replace('embed?', 'download?');
		}
		else if(url.includes("https://1drv.ms/"))
		{
		  url = "https://api.onedrive.com/v1.0/shares/u!" + btoa(url) + "/root/content";
		}
		else if (url.startsWith('above-bucket-not-a-url')) {
			url = await getAvttStorageUrl(url, true)
		}
		let newmap = $(`<video style="${newmapSize} position: absolute; top: 0; left: 0;z-index:10" playsinline autoplay loop data-volume='0.25' onplay="this.volume=${videoVolume/100}" id="scene_map" src="${url}" />`);
		newmap.off("loadeddata").one("loadeddata", callback);
		newmap.off("error").on("error", map_load_error_cb);

		if (width == null) {
			newmap.off("loadedmetadata").on("loadedmetadata", function (e) {
				noisy_log("video width:", this.videoWidth);
				noisy_log("video height:", this.videoHeight);
				$('#scene_map').width(this.videoWidth);
				$('#scene_map').height(this.videoHeight);
				$("#scene_map_container").toggleClass('map-loading', false);
			});
		}
		else{
			$("#scene_map_container").toggleClass('map-loading', false);
		}
		$("#map_items").append(newmap);

	}

	$('#scene_map ~ #scene_map').remove()
	
}

/**
 * Displays a marker at the given point in the given color.
 * Scrolls to marker if dontscroll flag is not set
 * @param {Object} data see Main.js: init_ui -> tempOverlay.dblclick function for details
 * @param {Boolean} dontscroll prevent scrolling
 */
function set_pointer(data, dontscroll = false) {
	const w = $(window);

	let marker = $("<div></div>");
	marker.css({
		"position": "absolute",
		"top": data.y - 50,
		"left": data.x - 50,
		"width": "100px",
		"height": "100px",
		"z-index": "30",
		"border-radius": "50%",
		"opacity": "1.0",
		"border-width": "18px",
		"border-style": "double",
		"border-color": data.color,
		"transform": `scale(${(1 / window.ZOOM)})`,
		"--ping-scale":`${(1 / window.ZOOM)}`,
		"animation": 'pingAnimate linear 3s infinite',
		"filter": "drop-shadow(1px 1px 0px #000)"
	});
	$("#tokens").append(marker);


	setTimeout(function(){marker.fadeOut(1000)}, 2000);
	setTimeout(function(){marker.remove()}, 3000);


	// Calculate pageX and pageY and scroll there!

	if(!dontscroll){
		let pageX = Math.round(data.x * window.ZOOM - (w.width() / 2));
		let pageY = Math.round(data.y * window.ZOOM - (w.height() / 2));
		let sidebarSize = ($('#hide_rightpanel.point-right').length>0 ? get_sidebar_width() : 0);
		$("html,body").animate({
			scrollTop: pageY + window.VTTMargin,
			scrollLeft: pageX + window.VTTMargin + sidebarSize/2,
		}, 500);
	}
}



/**
 * Add .notification and .highlight-gamelog classes to #switch_gamelog.
 * @param {string} color - a valid css color
 */
function flash_tokens_tab(color) {
	const tokensTab = window.DM ? $("#switch_tokens") : $("#switch_characters");
	// unlike the gamelog, we don't want this to stay highlighted. Just flash it, and be done
	tokensTab.css("--player-border-color", color);
	tokensTab.addClass("notification");
	setTimeout(function() {
		tokensTab.removeClass("notification");
	}, 800);
}

function select_next_tab() {
	const currentlySelected = $(".sidebar__controls .selected-tab");
	if (currentlySelected.attr("id") === "switch_settings") {
		return; // already as far right as we can go
	}
	const nextTab = currentlySelected.next();
	if (nextTab.length === 1) {
		change_sidbar_tab(nextTab).catch(showError);
	}
}
function select_prev_tab() {
	const currentlySelected = $(".sidebar__controls .selected-tab");
	if (currentlySelected.attr("id") === "switch_gamelog") {
		return; // already as far left as we can go
	}
	const previousTab = currentlySelected.prev();
	if (previousTab.length === 1) {
		change_sidbar_tab(previousTab).catch(showError);
	}
}

/**
 * Triggers sidebar tab change based on given event.
 * @param {event} e click event
 */
function switch_control(e) {
	change_sidbar_tab($(e.currentTarget)).catch(showError);
}

/**
 * Removes 'active' classes from active sidebar tab
 */
function deselect_all_sidebar_tabs() {
	$(".sidebar-tab-image").removeClass("ct-primary-box__tab--extras ddbc-tab-list__nav-item ddbc-tab-list__nav-item--is-active");
	$(".selected-tab").removeClass("selected-tab");
}

/**
 * Changes the active tab in the sidebar.
 * @param {DOMObject} clickedTab selected DOM object.
 * @param {Boolean} isCharacterSheetInfo switch back to gamelog if false
 */
async function change_sidbar_tab(clickedTab, isCharacterSheetInfo = false) {
	await disable_draggable_change_folder();

	deselect_all_sidebar_tabs();
	clickedTab.addClass("selected-tab").removeClass("notification");
	clickedTab.find(".sidebar-tab-image").addClass("ct-primary-box__tab--extras ddbc-tab-list__nav-item ddbc-tab-list__nav-item--is-active");

	close_sidebar_modal();
	$(clickedTab.attr("data-target")).addClass('selected-tab');

	// switch back to gamelog if they change tabs
	if (!isCharacterSheetInfo) {
		// This only happens when `is_character_page() == true` and the user clicked the gamelog tab.
		// This is an important distinction, because we switch to the gamelog tab when the user clicks info on their character sheet that causes details to be displayed instead of the gamelog.
		// Since the user clicked the tab, we need to show the gamelog instead of any detail info that was previously shown.
		getGameLogButton().click();
	}
}



function use_iframes_for_monsters() { // this is just in case we find a bug and need to give users an easy way to fall back to iframes
	close_sidebar_modal();
	$("#resizeDragMon").remove();
	window.fetchMonsterStatBlocks = true;
	localStorage.setItem("use_iframes_for_monsters", "true");
}
function stop_using_iframes_for_monsters() { // this is just in case we find a bug and need to give users an easy way to fall back to iframes
	close_sidebar_modal();
	$("#resizeDragMon").remove();
	window.fetchMonsterStatBlocks = false;
	localStorage.setItem("use_iframes_for_monsters", "false");
}
function should_use_iframes_for_monsters() {
	if (window.fetchMonsterStatBlocks === undefined) {
		window.fetchMonsterStatBlocks = localStorage.getItem("use_iframes_for_monsters") === "true";
	}
	return window.fetchMonsterStatBlocks;
}



async function popout_all_selected_token_stat(selectedTokens) {
	const fetchMonsters =[];
	const tokens = [];
	const getTokensToFetch = (token) => {
		if (token.options.statBlock) {
			const {pcURL} = token.getCustomPcUrl();
			if (pcURL) return;
		}
		if(token.isMonster()){
			fetchMonsters.push(token.options.monster)
		}
		tokens.push(token);

	};
	if(!selectedTokens){
		forSelTokens((token) =>{
			getTokensToFetch(token)
		});
	} else{
		Object.values(selectedTokens).forEach((token) => {
			getTokensToFetch(token)
		});
	}

	const promiseMonsters = new Promise((resolve) => {
		fetch_and_cache_monsters(fetchMonsters, function () {
			resolve();
		});
	});
	promiseMonsters.then(() => {
			tokens.every(async (token) => {
			let container = $(`<div class='popout-prep'></div>`);
			if(token.isPlayer()) return;

			const allowedToOpen = window.DM || token.options.player_owned;
			if(!allowedToOpen)
				return;
			if (token.options.statBlock) {
				const {customStatBlock, pcURL} = token.getCustomPcUrl();
				if (pcURL) return;
				const monsterId = !customStatBlock && token.options.statBlock == token.options.monster ? token.options.monster : undefined;
				if(!customStatBlock && !monsterId)
					return;
				await load_monster_stat(monsterId, token.options.id, customStatBlock, container);
			}
			else if(token.options.monster){
				await load_monster_stat(token.options.monster, token.options.id, undefined, container);
			}
			await async_sleep(1);
			const windowName = `${token.options.name}_${token.options.id}`.replaceAll(/(\r\n|\n|\r)/gi, "").trim();
			const isPcTempalate = container.find('.dnd-sheet');
			const width = isPcTempalate.length > 0 ? 800 : undefined;
			popoutWindow(windowName, container.find(".avtt-stat-block-container"), width);
			store_popout_stat_block(windowName, token);
			bind_popout_stat_block_events(windowName, token.options.id);
			close_player_monster_stat_block();
		});
	});

}

function store_popout_stat_block(windowName, token){
	const currentPopouts = JSON.parse(localStorage.getItem('popout_stat_blocks')) || {};
	currentPopouts[windowName] = token;
	localStorage.setItem('popout_stat_blocks', JSON.stringify(currentPopouts));
}

function clear_popout_stat_block(windowName){
	const currentPopouts = JSON.parse(localStorage.getItem('popout_stat_blocks')) || {};
	delete currentPopouts[windowName];
	localStorage.setItem('popout_stat_blocks', JSON.stringify(currentPopouts));
}

function clear_all_popout_stat_blocks(){
	localStorage.removeItem('popout_stat_blocks');
}

function bind_popout_stat_block_events(windowName, tokenId){
	const popoutWindow = window.childWindows[windowName];
	if(!popoutWindow || popoutWindow.closed)
		return;

	const popoutBody = $(popoutWindow.document).find("body");
	const popoutStatBlock = popoutBody.find(".avtt-stat-block-container").first();
	if(popoutStatBlock.length === 0)
		return;

	popoutStatBlock.find("span.hideme").parent().parent().hide();
	if(window.TOKEN_OBJECTS?.[tokenId] || window.all_token_objects?.[tokenId])
		inject_statblock_buff_dropdown(popoutBody, tokenId);

	if(popoutStatBlock.find('.dnd-sheet').length > 0){
		const token = window.TOKEN_OBJECTS?.[tokenId] || window.all_token_objects?.[tokenId];
		const noteId = popoutStatBlock.attr('data-stat-id') || token?.options?.statBlock;
		window.JOURNAL.bindDndSheetTemplateEvents(noteId, popoutStatBlock, popoutBody, {tokenId, showControls: false});
	}

	const getRollContext = () => {
		const token = window.TOKEN_OBJECTS?.[tokenId] || window.all_token_objects?.[tokenId];
		return {
			displayName: token ? (token.options?.revealname === true ? token.options.name : '') : popoutStatBlock.find(".mon-stat-block__name-link").text(),
			creatureAvatar: token?.options?.imgsrc
		};
	};
	const rollButtons = popoutBody.find(".avtt-roll-button");
	rollButtons.off('pointerdown.click touchstart.click').on('pointerdown.click touchstart.click', function(clickEvent){
		if(clickEvent.button === 2) return;
		clickEvent.preventDefault();
		clickEvent.stopPropagation();
		clickEvent.stopImmediatePropagation();
		const {displayName, creatureAvatar} = getRollContext();
		roll_button_clicked(clickEvent, displayName, creatureAvatar, "monster", tokenId);
	});
	rollButtons.off("contextmenu")
		.on("contextmenu", function(contextmenuEvent){
			const {displayName, creatureAvatar} = getRollContext();
			roll_button_contextmenu_handler(contextmenuEvent, displayName, creatureAvatar, "monster", tokenId);
		})
		.on("contextmenu.popoutMenu", function(){
			const popoutDocument = popoutWindow.document;
			$(popoutDocument).find("body").append($("div[role='presentation']").clone(true, true));
			const popoutContext = $(popoutDocument).find(".dcm-container");
			const maxLeft = popoutWindow.innerWidth - popoutContext.width();
			const maxTop = popoutWindow.innerHeight - popoutContext.height();
			if(parseInt(popoutContext.css("left")) > maxLeft)
				popoutContext.css("left", maxLeft);
			if(parseInt(popoutContext.css("top")) > maxTop)
				popoutContext.css("top", maxTop);
			$(popoutDocument).find("div[role='presentation']").on("click", function(clickEvent){
				if (clickEvent.target !== clickEvent.currentTarget) return;
				$(popoutDocument).find("div[role='presentation']").remove();
			});
			$(popoutDocument).find(".dcm-roll-button").on("click", function(){
				$(popoutDocument).find("div[role='presentation']").remove();
			});
			$(".dcm-backdrop").remove();
		});
	return;
}
function restore_popout_stat_blocks(){
	const storedPopouts = JSON.parse(localStorage.getItem('popout_stat_blocks') || '{}');
	const newTokens = [];
	for(const [windowName, storedToken] of Object.entries(storedPopouts)){
		const popoutWindow = window.open('', windowName);
		if(!popoutWindow || popoutWindow.closed){
			clear_popout_stat_block(windowName);
			continue;
		}

		const popoutStatBlock = $(popoutWindow.document).find(".avtt-stat-block-container").first();
		if(popoutWindow.document.title !== windowName && popoutStatBlock.length === 0){
			popoutWindow.close();
			clear_popout_stat_block(windowName);
			continue;
		}

		const tokenOptions = storedToken?.options || storedToken;
		if(!tokenOptions || typeof tokenOptions !== 'object' || !tokenOptions.id){
			popoutWindow.close();
			clear_popout_stat_block(windowName);
			continue;
		}

		window.childWindows[windowName] = popoutWindow;
		popoutWindow.onbeforeunload = function(){
			closePopout(windowName);
		};
		const token = new Token(JSON.parse(JSON.stringify(tokenOptions)));
		newTokens.push(token);
		window.all_token_objects = window.all_token_objects || {};
		window.all_token_objects[token.options.id] = token;	
	}
	popout_all_selected_token_stat(newTokens);
}
function open_selected_token_stat() {
	const selectedTokens = window.CURRENTLY_SELECTED_TOKENS;
	if (!selectedTokens || selectedTokens.length < 1)
		return;
	
	const token = window.TOKEN_OBJECTS[selectedTokens[0]];
	const isPlayerToken = token.isPlayer();
	const allowedToOpen = window.DM || isPlayerToken || token.options.player_owned;
	if(!allowedToOpen)
		return;
	const currentlyOpen = $(`#resizeDragMon:not(.hideMon) .avtt-stat-block-container[data-token-id="${token.options.id}"], #sheet iframe[data-sheet_url="${token.options.sheet}"]`);
	if(currentlyOpen.length > 0){
		currentlyOpen.closest('.moveableWindow').find('#monster_close_title_button, #player_close_title_button, .title_bar_close_button').click();
		return;
	};
	if (isPlayerToken) {
		open_player_sheet(token.options.sheet, undefined, token.options.name);
	}
	else if (token.options.statBlock) {
		const {customStatBlock, pcURL} = token.getCustomPcUrl();
		if (pcURL) {
			open_player_sheet(pcURL, undefined, token.options.name);
		}
		else{
			const monsterId = !customStatBlock && token.options.statBlock == token.options.monster ? token.options.monster : undefined;
			load_monster_stat(monsterId, token.options.id, customStatBlock);
		}
	}
	else if (token.options.monster) {
		load_monster_stat(token.options.monster, token.options.id);
	}
}

/**
 * Loads and displays a monster stats block
 * @param {Number} monsterId given monster ID
 * @param {UUID} tokenId selected token ID
 */
async function load_monster_stat(monsterId, tokenId, customStatBlock=undefined, container, bringToFront=true) {
	const token = window.TOKEN_OBJECTS[tokenId] || window.all_token_objects[tokenId];
	if (!token) {
		return null;
	}
	container = container ?? build_draggable_monster_window(tokenId, bringToFront)
	if(customStatBlock){
		await display_stat_block_in_container(customStatBlock, container, tokenId, customStatBlock);
		$(".sidebar-panel-loading-indicator").remove();
		container.attr('data-name', token.options.name);
		return container;
	}
	if(token.options.monster == 'open5e'){
		await new Promise((resolve) => {
			build_and_display_stat_block_with_id(token.options.stat, container, tokenId, function () {
				$(".sidebar-panel-loading-indicator").remove();
				container.attr('data-name', token.options.name);
				resolve();
			}, true);
		});
		return container;
	}
	if (should_use_iframes_for_monsters()) {
		container.find('.avtt-stat-block-container').remove();
		container.append(load_monster_stat_iframe(monsterId, tokenId));
		return container;
	}
	await new Promise((resolve) => {
		build_and_display_stat_block_with_id(monsterId, container, tokenId, function () {
			$(".sidebar-panel-loading-indicator").remove();
			container.attr('data-name', token.options.name);
			resolve();
		});
	});
	return container;
}

function load_monster_stat_iframe(monsterId, tokenId) {

	console.group("load_monster_stat")
	// monster block exists
	if($("#monster_block").length > 0){
		// same monster, update trackers and return early
		if ($("#monster_block").attr("data-monid") == monsterId){
			const token = window.TOKEN_OBJECTS[tokenId];
			// rebuild any ability trackers specific to this token
			rebuild_ability_trackers($("#monster_block").contents(), tokenId)

			$("#resizeDragMon").removeClass("hideMon");
			console.groupEnd()
			return
		}
		// clean up old monster block before removing
		$("#monster_block").attr("id","old_monster_block")
		$("#old_monster_block").hide()
		$(".sidebar-panel-loading-indicator").show()
		$("#old_monster_block").off("load")
		$("#old_monster_block").attr("src", null)
		$('#old_monster_block').remove();
		$("#resizeDragMon").removeClass("hideMon");
	}
	const container = $(`<div class='container avtt-stat-block-container'></div>`)
	const iframe = $(`<iframe id='monster_block' data-monid='${monsterId}' style='width: 100%; height:100%; position:relative;'>`);
	iframe.css("display", "none");


	window.StatHandler.getStat(monsterId, function(stats) {
		iframe.on("load", function(event) {
			const contents = $(event.target).contents()
			contents.find("body[class*='marketplace']").replaceWith($("<div id='noAccessToContent' style='height: 100%;text-align: center;width: 100%;padding: 10px;font-weight: bold;color: #944;'>You do not have access to this content on DndBeyond.</div>"));
			contents.find("#mega-menu-target").remove();
			contents.find(".site-bar").remove();
			contents.find(".page-header").remove();
			contents.find(".homebrew-comments").remove();
			contents.find("header").hide();
			contents.find("#site-main").css("padding", "0px");
			contents.find("#footer").remove();
			const img = contents.find(".detail-content").find(".image");
			const statblock = contents.find(".mon-stat-block");
			if (img.length == 1) {
				img.insertAfter(statblock);
				const sendToGamelog = $("<button>Send IMG To Gamelog</button>");
				img.css("text-align", "center");
				img.append(sendToGamelog);

				const imgsrc = img.find("a").attr('href');
				sendToGamelog.click(function() {
					const msgdata = {
						player: window.PLAYER_NAME,
						img: window.PLAYER_IMG,
						text: "<img width='100%' class='magnify' href='" + imgsrc + "' src='" + imgsrc + "'>",
					};

					window.MB.inject_chat(msgdata);
				});
			}


			scan_monster(contents, stats, tokenId);
			contents.find("a").attr("target", "_blank");
			$(".sidebar-panel-loading-indicator").hide()
			$("#monster_block").fadeIn("slow")
			console.groupEnd()
		});

		iframe.attr('src', stats.data.url)
	})

	$(iframe).on("load", function(event){
		const tooltipCSS = $(`<style>.hovering-tooltip{ display: block !important; left: 5px !important; right: 5px !important; pointer-events: none !important; min-width: calc(100% - 10px);} </style>`);
		$("head", $("#monster_block").contents()).append(tooltipCSS);

		$("body", $("#monster_block").contents()).css('width', 'calc(100% + 670px)');
		$("#site", $("#monster_block").contents()).css('padding-right', '670px');

		$(".tooltip-hover", $("#monster_block").contents()).on("mouseover mousemove", function(){
			$("#db-tooltip-container .body .tooltip, #db-tooltip-container", $("#monster_block").contents()).toggleClass("hovering-tooltip", true);
		});
		$(".tooltip-hover", $("#monster_block").contents()).on("mouseout", function(){
			$("#db-tooltip-container .body .tooltip, #db-tooltip-container", $("#monster_block").contents()).toggleClass("hovering-tooltip", false);
		});

		// if the user right-clicks a tooltip, send it to the gamelog
		$(event.target).contents().off("contextmenu").on("contextmenu", ".tooltip-hover", function(clickEvent) {
			clickEvent.preventDefault();
			clickEvent.stopPropagation();

			const toPost = $("#db-tooltip-container", $("#monster_block").contents()).clone();
			toPost.find(".waterdeep-tooltip").attr("style", "display:block!important");
			toPost.find(".tooltip").attr("style", "display:block!important");
			toPost.css({
				"top": "0px",
				"left": "0px",
				"position": "relative"
			});
			toPost.find(".tooltip").css({
				"max-height": "1000px",
				"min-width": "0",
				"max-width": "100%",
				"width": "100%"
			});
			toPost.find(".tooltip-header").css({
				"min-height": "70px",
				"height": "auto"
			});
			toPost.find(".tooltip-body").css({
				"max-height": "1000px"
			});
			window.MB.inject_chat({
				player: window.PLAYER_NAME,
				img: window.PLAYER_IMG,
				text: toPost.html()
			});
		});
	});
	container.append(iframe);
	return container;
}

function build_draggable_monster_window(tokenId, bringToFront=true) {

	$("#resizeDragMon").append(build_combat_tracker_loading_indicator())
	let container = $("<div id='resizeDragMon'/>");

	if($("#site #resizeDragMon").length>0){
		$("#resizeDragMon iframe").remove();
		$("#resizeDragMon").removeClass("hideMon");
		container = $("#resizeDragMon");
	}
	container.resize(function(e) {
		e.stopPropagation();
	});
	const token = window.TOKEN_OBJECTS[tokenId];
	if(!$("#site #resizeDragMon").length>0){
		$("#site").prepend(container);
	}

	/*Set draggable and resizeable on monster sheets for players. Allow dragging and resizing through iFrames by covering them to avoid mouse interaction*/
	if($("#monster_close_title_button").length==0) {
		const monster_close_title_button = $('<div id="monster_close_title_button"><svg class="" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(-45 50 50)"><rect></rect></g><g transform="rotate(45 50 50)"><rect></rect></g></svg></div>');
		container.append(monster_close_title_button);
		monster_close_title_button.click(function() {
			close_player_monster_stat_block();
		});
	}
	let popoutButton = $("#resizeDragMon .popout-button");
	if (popoutButton.length==0){
		popoutButton =$('<div class="popout-button"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 0 24 24" width="18px" fill="#000000"><path d="M0 0h24v24H0V0z" fill="none"/><path d="M18 19H6c-.55 0-1-.45-1-1V6c0-.55.45-1 1-1h5c.55 0 1-.45 1-1s-.45-1-1-1H5c-1.11 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6c0-.55-.45-1-1-1s-1 .45-1 1v5c0 .55-.45 1-1 1zM14 4c0 .55.45 1 1 1h2.59l-9.13 9.13c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0L19 6.41V9c0 .55.45 1 1 1s1-.45 1-1V4c0-.55-.45-1-1-1h-5c-.55 0-1 .45-1 1z"/></svg></div>')
		container.append(popoutButton);
	}
	popoutButton.off('click.popout').on('click.popout', function() {
		let name = $("#resizeDragMon .avtt-stat-block-container .mon-stat-block__name-link").text();
		const windowName = `${token?.options?.name ? token.options.name : name}_${tokenId ? tokenId : ''}`.replaceAll(/(\r\n|\n|\r)/gi, "").trim();	
		popoutWindow(windowName, $("#resizeDragMon .avtt-stat-block-container"), $("#resizeDragMon").width(), $("#resizeDragMon").height());
		store_popout_stat_block(windowName, token);
		bind_popout_stat_block_events(windowName, tokenId);
		monster_close_title_button.click();
	});
	container.addClass("moveableWindow");
	if(!container.hasClass("minimized")) {
		container.addClass("restored");
	}
	else{
		container.dblclick();
	}
	container.resizable({
		addClasses: false,
		handles: "all",
		containment: "#windowContainment",
		distance: 5,
		cancel: 'input, [contenteditable]',
		start: function() {
			$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));
		},
		stop: function() {
			$('.iframeResizeCover').remove();
		},
		minWidth: 200,
		minHeight: 200
	});
	frame_z_index_when_click(container, true, bringToFront);
	container.draggable({
		addClasses: false,
		scroll: false,
		containment: "#windowContainment",
		distance: 5,
		start: function() {
			$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));
		},
		stop: function() {
			$('.iframeResizeCover').remove();
		},
		cancel: 'input, select, [contenteditable], .avtt-statblock-buffs'
	});
	minimize_player_monster_window_double_click(container);

	return container;
}


/**
 * Hides any open monster stat block windows.
 */
function close_player_monster_stat_block() {
	$("#resizeDragMon.minimized").dblclick();
	$("#resizeDragMon").addClass("hideMon");
}

/**
 * Register event to minimize/restore the monster stat block window when double clicking the DOMObject.
 * @param {DOMObject} titleBar the window's title bar
 */
function minimize_player_monster_window_double_click(titleBar) {

	titleBar.off('dblclick').on('dblclick', function(e) {
		if(e.target.id != titleBar[0].id && !e.target.classList.contains("monster_title")) return
		if (titleBar.hasClass("restored")) {
			titleBar.data("prev-height", titleBar.height());
			titleBar.data("prev-width", titleBar.width() - 3);
			titleBar.data("prev-top", titleBar.css("top"));
			titleBar.data("prev-left", titleBar.css("left"));
			titleBar.css("top", titleBar.data("prev-minimized-top"));
			titleBar.css("left", titleBar.data("prev-minimized-left"));
			titleBar.height(23);
			titleBar.width(200);
			titleBar.addClass("minimized");
			titleBar.removeClass("restored");
			// titleBar.prepend('<div class="monster_title">Monster: '+$("#resizeDragMon iframe").contents().find(".mon-stat-block__name-link").text()+"</div>");
			titleBar.prepend('<div class="monster_title">Monster: '+titleBar.attr('data-name')+"</div>");

		} else if(titleBar.hasClass("minimized")) {
			titleBar.data("prev-minimized-top", titleBar.css("top"));
			titleBar.data("prev-minimized-left", titleBar.css("left"));
			titleBar.height(titleBar.data("prev-height"));
			titleBar.width(titleBar.data("prev-width"));
			titleBar.css("top", titleBar.data("prev-top"));
			titleBar.css("left", titleBar.data("prev-left"));
			titleBar.addClass("restored");
			titleBar.removeClass("minimized");
			$(".monster_title").remove();

		}
	});
}

/**
 * Creates sidebar menu.
 * @returns void
 */
async function init_controls() {
	if($("#switch_gamelog").length > 0){
			if($('#settings-panel').length == 0){
				init_sidebar_tabs();
			}
		return;
	}


	if (is_characters_page()) {
		$(".ct-sidebar").css("top", "-2px");
	} else {
		$(".sidebar").css("top", "2px");
	}
	$(".sidebar").css("height", "calc(100vh - 24px)");

	$(".ct-sidebar__inner button[aria-label='Unlocked']").click(); // Click on the padlock icon  // This is safe to call multiple times
	getGameLogButton().click();

	init_sidebar_tabs();
	let sidebarControlsParent = is_characters_page() ? $(".ct-sidebar__inner>[class*='styles_controls']") : $(".sidebar__controls");
	sidebarControlsParent.find(".avtt-sidebar-controls").remove();
	sidebarControlsParent.children().css({ "visibility": "hidden", "width": "0px", "height": "0px", "position": "absolute" });
	sidebarControlsParent.css({ "display": "block", "visibility": "visible", "height": "28px", "position": "relative", "top": "0px", "left": "0px" });

	let sidebarControls = $("<div class='avtt-sidebar-controls' style='width:100%;height:100%;display:flex;'></div>");
	sidebarControlsParent.append(sidebarControls);

	let hider = $("<div id='hide_rightpanel' class='ddbc-tab-options--layout-pill point-right hasTooltip button-icon hideable' data-name='Show/hide sidebar (q)' data-visible=1><div class='ddbc-tab-options__header-heading'><span class='material-icons button-icon'>chevron_right</span></div></div>");
	hider.click(toggle_sidebar_visibility);
	sidebarControls.append(hider);
	if (is_encounters_page() || is_campaign_page()) {
		hider.css("top", "-3px");
	}

	b1 = $("<div id='switch_gamelog' class='tab-btn selected-tab hasTooltip button-icon leading-edge' data-name='Gamelog' data-target='.glc-game-log'></div>").click(switch_control);
	b1.append('<div class="sidebar-tab-image ct-primary-box__tab--extras ddbc-tab-list__nav-item ddbc-tab-list__nav-item--is-active" style="width:100%;height:100%;"><svg class="gamelog-button__icon" width="18" height="18" viewBox="0 0 18 18"><path fill-rule="evenodd" clip-rule="evenodd" d="M15 10C15 10.551 14.551 11 14 11H9C8.735 11 8.48 11.105 8.293 11.293L6 13.586V12C6 11.447 5.552 11 5 11H4C3.449 11 3 10.551 3 10V4C3 3.449 3.449 3 4 3H14C14.551 3 15 3.449 15 4V10ZM14 1H4C2.346 1 1 2.346 1 4V10C1 11.654 2.346 13 4 13V16C4 16.404 4.244 16.77 4.617 16.924C4.741 16.975 4.871 17 5 17C5.26 17 5.516 16.898 5.707 16.707L9.414 13H14C15.654 13 17 11.654 17 10V4C17 2.346 15.654 1 14 1ZM12 6H6C5.448 6 5 6.447 5 7C5 7.553 5.448 8 6 8H12C12.552 8 13 7.553 13 7C13 6.447 12.552 6 12 6Z" fill="currentColor"></path></svg></div>');
	sidebarControls.append(b1);

	if (DM) {
		let b2 = $("<div id='switch_tokens' class='tab-btn hasTooltip button-icon blue-tab' data-name='Tokens' data-target='#tokens-panel'></div>").click(switch_control);
		let b2ImageDiv = $('<div></div>');
		let b2ImageDivWrapper = $('<div class="sidebar-tab-image" style="width:100%;height:100%;"></div>');
		let b2Image = `${window.EXTENSION_PATH}assets/icons/character.svg`;
		b2ImageDiv.css({ "mask": `url(${b2Image}) no-repeat center / contain`, "-webkit-mask": `url(${b2Image}) no-repeat center / contain` });
		b2ImageDivWrapper.append(b2ImageDiv);
		b2.append(b2ImageDivWrapper);
		sidebarControls.append(b2);

		let b3 = $("<div id='switch_scenes' class='tab-btn hasTooltip button-icon blue-tab' data-name='Scenes' data-target='#scenes-panel'></div>").click(switch_control);
		let b3ImageDiv = $('<div></div>');
		let b3ImageDivWrapper = $('<div class="sidebar-tab-image" style="width:100%;height:100%;"></div>');
		let b3Image = `${window.EXTENSION_PATH}assets/icons/photo.svg`;
		b3ImageDiv.css({
			"mask": `url(${b3Image}) no-repeat center / contain`,
			"-webkit-mask": `url(${b3Image}) no-repeat center / contain`
		});
		b3ImageDivWrapper.append(b3ImageDiv);
		b3.append(b3ImageDivWrapper);
		sidebarControls.append(b3);
	} else {
		let b2 = $("<div id='switch_characters' class='tab-btn hasTooltip button-icon blue-tab' data-name='Players' data-target='#players-panel'></div>").click(switch_control);
		let b2ImageDiv = $('<div></div>');
		let b2ImageDivWrapper = $('<div class="sidebar-tab-image" style="width:100%;height:100%;"></div>');
		let b2Image = `${window.EXTENSION_PATH}assets/icons/character.svg`;
		b2ImageDiv.css({ "mask": `url(${b2Image}) no-repeat center / contain`, "-webkit-mask": `url(${b2Image}) no-repeat center / contain` });
		b2ImageDivWrapper.append(b2ImageDiv);
		b2.append(b2ImageDivWrapper);
		sidebarControls.append(b2);
	}

	
	b6 = $("<div id='switch_sounds' class='tab-btn hasTooltip button-icon blue-tab' data-name='Sounds' data-target='#sounds-panel'></div>");
	let b6ImageDiv = $('<div></div>');
	let b6ImageDivWrapper = $('<div class="sidebar-tab-image" style="width:100%;height:100%;"></div>');
	let b6Image = `${window.EXTENSION_PATH}assets/icons/speaker.svg`;
	b6ImageDiv.css({
		"mask": `url(${b6Image}) no-repeat center / contain`,
		"-webkit-mask": `url(${b6Image}) no-repeat center / contain`
	});
	b6ImageDivWrapper.append(b6ImageDiv);
	b6.append(b6ImageDivWrapper);
	b6.click(switch_control);
	sidebarControls.append(b6);
	

	b4 = $("<div id='switch_journal' class='tab-btn hasTooltip button-icon blue-tab' data-name='Journal' data-target='#journal-panel'></div>");
	let b4ImageDiv = $('<div></div>');
	let b4ImageDivWrapper = $('<div class="sidebar-tab-image" style="width:100%;height:100%;"></div>');
	let b4Image = `${window.EXTENSION_PATH}assets/conditons/note.svg`;
	b4ImageDiv.css({ "mask": `url(${b4Image}) no-repeat center / contain`, "-webkit-mask": `url(${b4Image}) no-repeat center / contain` });
	b4ImageDivWrapper.append(b4ImageDiv);
	b4.append(b4ImageDivWrapper);
	b4.click(switch_control);
	sidebarControls.append(b4);



	/*b4 = $("<button id='switch_spell' class='tab-btn hasTooltip button-icon' data-name='Spells' data-target='#spells-panel'></button>").click(switch_control);
	b4.append("<img src='"+window.EXTENSION_PATH + "assets/icons/magic-wand.svg' height='100%;'>");
	sidebarControls.append(b4);*/

	b7 = $("<div id='switch_settings' class='tab-btn hasTooltip button-icon trailing-edge blue-tab' data-name='Settings' data-target='#settings-panel'></div>");

	let b7ImageDiv = $('<div></div>');
	let b7ImageDivWrapper = $('<div class="sidebar-tab-image" style="width:100%;height:100%;"></div>');
	let b7Image = `${window.EXTENSION_PATH}assets/icons/cog.svg`;
	b7ImageDiv.css({ "mask": `url(${b7Image}) no-repeat center / contain`, "-webkit-mask": `url(${b7Image}) no-repeat center / contain` });
	b7ImageDivWrapper.append(b7ImageDiv);
	b7.append(b7ImageDivWrapper);
	b7.click(switch_control);
	sidebarControls.append(b7);

	$(".tab-btn").on("click", function(e) {
		$(".tab-btn").removeClass('selected-tab');
		$(e.currentTarget).toggleClass('selected-tab');
	});

	if (!DM) {
		sidebarControls.addClass("player");
	}
	addGamelogPopoutButton()
	$('ol[class*="GameLogEntries"]').off('click').on('click', '.tooltip-hover[href*="https://www.dndbeyond.com/sources/dnd/"], .int_source_link ', function(event){
		event.preventDefault();
		render_source_chapter_in_iframe(event.target.href);
	});
}

const MAX_ZOOM_STEP = 20
/**
 * Register event for mousewheel zoom.
 */
function init_mouse_zoom() {
	if(window.mouseZoomInitialized) return;
	window.mouseZoomInitialized = true;
	window.addEventListener('wheel', function (e) {
		if (e.ctrlKey) {
			e.preventDefault();
			e.stopPropagation();
			if (e.deltaY > MAX_ZOOM_STEP) {
				throttledZoom(0.9,0,e.clientX,e.clientY);
			}
			else if (e.deltaY < -MAX_ZOOM_STEP) { //-ve, zoom out
				throttledZoom(1.1,0,e.clientX,e.clientY);
			}
			else {
				throttledZoom(- 0.01 * e.deltaY,2,e.clientX,e.clientY)
			}
		}
	}, { passive: false } );
	
	let dist1=0;
	let start_scale=window.ZOOM;
	let zsx=0, zsy=0;
	let touchMode = 0;
	let touchTimeout;
	function getDist(ts) {
  		const dx = ts[0].clientX - ts[1].clientX;
		const dy = ts[0].clientY - ts[1].clientY;
		return Math.sqrt(dx * dx + dy * dy);
	}
	function start_pinch(ev) {
		if (ev.targetTouches.length == 2) {
			ev.preventDefault()
			ev.stopPropagation();
			const ts = ev.targetTouches;
			dist1 = getDist(ts);
			start_scale = window.ZOOM;
			zsx = (ts[0].clientX + ts[1].clientX)/2;
			zsy = (ts[0].clientY + ts[1].clientY)/2;
			touchMode = 2;
		}
	}
	let suppressed = null;
	function move_pinch(ev) {
		if(ev && touchMode == 2) {
			ev.preventDefault()
			ev.stopPropagation();
			if (ev.targetTouches.length == 2) {
				const dist2 = getDist(ev.targetTouches)
              			const factor = dist2 / dist1;
				const newScale = start_scale * factor;
				throttledZoom(newScale, 1, zsx, zsy);
			}
	        }
        }

		document.addEventListener('touchstart', start_pinch, { passive: false });
		document.addEventListener('touchmove', move_pinch, { passive: false });
		document.addEventListener("touchend", function (e) {
			if (touchTimeout) clearTimeout(touchTimeout);
			if (e.touches.length === 0) {
				touchTimeout = setTimeout(() => {
					touchMode = 0;
				}, 100);
			}
		});
		document.addEventListener("touchcancel", function (e) {
			//still needs to be tested - not sure how to trigger
			if ((e.touches == undefined || e.touches.length === 0) && touchMode === 2) {
				noisy_log("Touch interrupted. Resetting.");
				touchMode = 0;
				throttledZoom(start_scale, 1); //todo: x,y?
			}
		});

		//disable browser gestures (not sure: is there a more subtle way in CSS?)
		function prevent(e) { e.preventDefault(); }
		document.addEventListener("gesturestart", prevent);
		document.addEventListener("gesturechange", prevent);
		document.addEventListener("gestureend", prevent);


}


/**
 * Creates and displays splash screen
 */
function init_splash() {

	if (!get_avtt_setting_value("alwaysShowSplash") && localStorage.getItem("AboveVttLastUsedVersion") === window.AVTT_VERSION) {
		// the user only wants to see the splash screen when there's a new version, and this is not a new version
		noisy_log("not showing splash screen", localStorage.getItem("AboveVttLastUsedVersion"), window.AVTT_VERSION)
		return;
	}
	localStorage.setItem("AboveVttLastUsedVersion", window.AVTT_VERSION);

	let cont = $("<div id='splash'></div>");
	cont.append(`<h1 style='margin-top:0px; padding-bottom:2px;margin-bottom:2px; text-align:center'><img width='250px' src='${window.EXTENSION_PATH}assets/logo.png'><div style='margin-left:20px; display:inline;vertical-align:bottom;'>${window.AVTT_VERSION}${AVTT_ENVIRONMENT.versionSuffix}</div></h1>`);
	cont.append("<div style='font-style: italic;padding-left:80px;font-size:20px;margin-bottom:2px;margin-top:2px; margin-left:50px;'>Fine.. We'll do it ourselves..</div>");

	let s = $("<div/>");
	//s.append("<div style='display:inline-block;width:300px'>this stuff here<br>and here<br>and here</div>");
	s.append("");
	s.append(`
	<div style='display:inline-block; vertical-align:top;width:100%;'>
	<div style='padding-top:10px;padding-bottom:10px;'>
		This is a <b>FREE</b> opensource project, kept alive by developers contributing their time, Patrons chipping in with their cash, and users keeping alive the community. If you need help or want to report a bug reach out the <a style='text-decoration: underline;' target='_blank' href='https://discord.gg/cMkYKqGzRh'> the AboveVTT community on discord</a>
	</div>
	<div class='splashLinks'>
		<div class="splashLinkRow">
			<div><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://youtu.be/2GZ8q-hB7pg'>Youtube Tutorial</a></div>
			<div><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://discord.gg/cMkYKqGzRh'>Discord Server</a></div>
			<div><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://github.com/cyruzzo/AboveVTT'>GitHub</a></div>
			<div><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://www.patreon.com/AboveVTT'>Patreon</a></div>
		</div>

	</div>
	<div style='padding-top:10px;'>Project Owner/Founder: <b>Daniele <i>cyruzzo</i> Martini</b></div>
	</div>
	`);

	cont.append(s);

	//cont.append("<b>WARNING!</b>This is still a developement version, but a lot of brave adventurers are already playing on this. If you do play a session (or want to talk in general about this project)<a style='text-decoration: underline;' target='_blank' href='https://discord.gg/cMkYKqGzRh'> join the Discord Server</a>");


	/*ul = $("<ul/>");
	ul.append("<li><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://youtu.be/2GZ8q-hB7pg'>Youtube Tutorial</a></li>");
	ul.append("<li><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://discord.gg/cMkYKqGzRh'>Discord Server</a></li>");
	ul.append("<li><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://trello.com/b/00FhvA1n/bugtracking'>Trello Roadmap</a></li>");
	ul.append("<li><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://github.com/cyruzzo/AboveVTT'>GitHub</a></li>");
	ul.append("<li><a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://www.patreon.com/AboveVTT'>Patreon</a></li>");
	cont.append(ul);*/
	cont.append("");

	cont.append("<div style='padding-top:10px'>Contributors: <b>SnailDice (Nadav),Stumpy, Palad1N, KuzKuz, Coryphon, Johnno, Hypergig, JoshBrodieNZ, Kudolpf, Koals, Mikedave, Jupi Taru, Limping Ninja, Turtle_stew, Etus12, Cyelis1224, Ellasar, DotterTrotter, Mosrael, Bain, Faardvark, Azmoria, Natemoonlife, Pensan, H2, CollinHerber, Josh-Archer, TachyonicSpace, TheRyanMC, j3f (jeffsenn), MonstraG, Wyrmwood, Drenam1, Lauriel, Disil, WhoctorDo, HeroDragon33, Grimshok, SirWaltonOfSmeg, Jumbalicious79, Valamorde, Blue Kraken Gaming, jrglasgow, DaneCode</b></div>");


	cont.append("<br>AboveVTT is an hobby opensource project. It's completely free (like in Free Speech). The resources needed to pay for the infrastructure are kindly donated by the supporters through <a style='font-weight:bold;text-decoration: underline;' target='_blank' href='https://www.patreon.com/AboveVTT'>Patreon</a> , what's left is used to buy wine for cyruzzo");

	let patreons = $("<div id='patreons'/>");


	let shortener =  (p) => p.length>17 ? p.replaceAll(" ","").replaceAll("-","") : p;

	let patrons_list=$("<ul/>");

	$.ajax({
		url:'https://abovevtt-assets.s3.eu-central-1.amazonaws.com/patrons.json',
		success:function(data){
			JSON.parse(data).patrons.forEach( (el)=>{
				const li=$("<li/>").text( shortener(el.full_name));
				li.addClass(el.class);
				patrons_list.append(li);
			});
		}
	});

	patreons.append(patrons_list);
	cont.append(patreons);

	let closeButton = $(`<button class="ddbeb-modal__close-button qa-modal_close" title="Close Modal" ><svg class="" xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"><g transform="rotate(-45 50 50)"><rect x="0" y="45" width="100" height="10"></rect></g><g transform="rotate(45 50 50)"><rect x="0" y="45" width="100" height="10"></rect></g></svg></button>`);
	cont.append(closeButton);

	$(window.document.body).append(cont);
	window.addEventListener("pointerdown", close_splash_if_not_link);
}
function close_splash_if_not_link(event) {
	if (!event.target.closest('a')) close_splash();
}
function close_splash() {
	$("#splash").remove();
	window.removeEventListener("pointerdown", close_splash_if_not_link);
}




/**
 * Register event to minimize/restore a player window when double clicking the DOMObject.
 * @param {DOMObject} titleBar the window's title bar
 */
function minimize_player_window_double_click(titleBar) {
	titleBar.off('dblclick').on('dblclick', function() {
		if(titleBar.hasClass("restored")) {
			titleBar.data("prev-height", titleBar.height());
			titleBar.data("prev-width", titleBar.width() - 3);
			titleBar.data("prev-top", titleBar.css("top"));
			titleBar.data("prev-left", titleBar.css("left"));
			titleBar.css("top", titleBar.data("prev-minimized-top"));
			titleBar.css("left", titleBar.data("prev-minimized-left"));
			titleBar.height(23);
			titleBar.width(200);
			titleBar.addClass("minimized");
			titleBar.removeClass("restored");
			titleBar.prepend('<div class="player_title">Player: '+$("#sheet").attr("data-name")+"</div>");
		} else if(titleBar.hasClass("minimized")) {
			titleBar.data("prev-minimized-top", titleBar.css("top"));
			titleBar.data("prev-minimized-left", titleBar.css("left"));
			titleBar.height(titleBar.data("prev-height"));
			titleBar.width(titleBar.data("prev-width"));
			titleBar.css("top", titleBar.data("prev-top"));
			titleBar.css("left", titleBar.data("prev-left"));
			titleBar.addClass("restored");
			titleBar.removeClass("minimized");
			$(".player_title").remove();
		}
	});
}

/**
 * Move frames behind each other in the order they were clicked
 * @param {DOMObject} moveableFrame
 */
function frame_z_index_when_click(moveableFrame, install=false, bringToFront=true){
	if(install) {
		moveableFrame.on('pointerdown', (e) => frame_z_index_when_click($(e.currentTarget)));;
	}
	if(!bringToFront) return;
	const moveableWindows = $(".moveableWindow, [role='dialog']");
	const someFrameNotSet = moveableWindows.not("[style*='z-index']").length > 0;
	if (someFrameNotSet || moveableFrame.css('z-index') != 100000 || !moveableFrame.attr('style')?.includes('z-index')) {
		moveableFrame.css('z-index', 100000);
		moveableWindows.not(moveableFrame).each(function() {
			if($(this).css('z-index') > 100000) return;
			$(this).css('z-index',(Math.min($(this).css('z-index')-1, 99999)));
		});
	}
}



/**
 * Prepare character sheet window.
 * @returns void
 */
function  init_sheet() {
	if (is_characters_page()) {

		// in case we're re-initializing, remove these before adding them again
		$("#sheet_button").remove();
		$("#sheet_resize_button").remove();

		// when playing on the characters page, we need to do a little bit of UI manipulation so we do that here
		let  sheet_button = $("<div id='sheet_button' class='hasTooltip button-icon hideable ddbc-tab-options--layout-pill' data-name='Show/hide character sheet (SPACE)'><div class='ddbc-tab-options__header-heading'>SHEET</div></div>");
		sheet_button.css({ "position": "absolute", "top": "2px", "left": "-80px", "z-index": "999" });
		sheet_button.find(".ddbc-tab-options__header-heading").css({ "padding": "6px" });
		$(".avtt-sidebar-controls").append(sheet_button);
		sheet_button.click(function(e) {
			toggle_player_sheet();
		});
		let  sheet_resize_button = $("<div id='sheet_resize_button' class='hasTooltip button-icon hideable ddbc-tab-options--layout-pill' data-name='Resize character sheet'><div class='ddbc-tab-options__header-heading'>Toggle Sheet Size</div></div>");
		sheet_resize_button.css({ "position": "absolute", "top": "2px", "left": "-369px", "z-index": "999" });
		sheet_resize_button.find(".ddbc-tab-options__header-heading").css({ "padding": "6px" });
		$(".avtt-sidebar-controls").append(sheet_resize_button);
		// $(".ct-character-sheet__inner").append(sheet_resize_button);
		sheet_resize_button.click(function(e) {
			toggle_player_sheet_size();
		});

		if (window.innerWidth < 1200 || !is_player_sheet_open()) {
			sheet_resize_button.hide();
		}		
	}
	if($("#sheet").length == 0){
		let container = $("<div id='sheet'></div>");
		let iframe = $("<iframe src=''></iframe>")
		container.append(iframe);
	
		let  buttonleft = 0;
		let  buttonprev = 0;
	
		const player_close_title_button=$('<div id="player_close_title_button"><svg class="" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(-45 50 50)"><rect></rect></g><g transform="rotate(45 50 50)"><rect></rect></g></svg></div>');
		container.append(player_close_title_button);
		player_close_title_button.click(function() {
			close_player_sheet();
		});
	
		let  reload_button = $('<div id="reload_player_frame_button"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0V0z" fill="none"/><path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/></svg></div>)');
	
	
		reload_button.click(function() {
			let iframe = container.find("iframe");
			let currentSrc = iframe.attr('src');
			iframe.attr('src', currentSrc);
		});
		container.append(reload_button);
	
		$("#site").append(container);
	
	
		/*Set draggable and resizeable on player sheets. Allow dragging and resizing through iFrames by covering them to avoid mouse interaction*/
		container.addClass("moveableWindow");
		if(!container.hasClass("minimized")){
			container.addClass("restored");
		}
		container.resizable({
			addClasses: false,
			handles: "all",
			containment: "#windowContainment",
			start: function () {
				$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));
			},
			stop: function () {
				$('.iframeResizeCover').remove();
			},
			minWidth: 200,
			minHeight: 200
		});
		frame_z_index_when_click(container, true);
		container.draggable({
			addClasses: false,
			scroll: false,
			containment: "#windowContainment",
			start: function () {
				$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));
			},
			stop: function () {
				$('.iframeResizeCover').remove();
			}
		});
		minimize_player_window_double_click($("#sheet"));
	
	}
}




/**
 * Opens the character sheet window.
 * @param {String} sheet_url URL to DDB charater
 * @param {Boolean} closeIfOpen - currenlty not in use
 * @returns
 */
function open_player_sheet(sheet_url, closeIfOpen = true, playerName = '') {
	if($("#sheet.minimized").length > 0) {
		$("#sheet.minimized").dblclick();
	}
	noisy_log("open_player_sheet"+sheet_url);

	
	close_player_sheet(); // always close before opening

	let container = $("#sheet");
	let iframe = container.find("iframe");


	iframe.css('height', container.height() - 25);
	container.addClass("open");


	iframe.attr('data-sheet_url',sheet_url);
	iframe.attr('src', sheet_url);
	const playerId = sheet_url.split('/').pop();

	container.attr('data-name', playerName);
	// lock this sheet
	window.MB.sendMessage("custom/myVTT/lock", { player_sheet: sheet_url });
	iframe.off("load").on("load", function(event) {
		noisy_log("fixing up the character sheet");
		const where = $(event.target)[0].contentDocument;

		window.AVTT_INJECT("char", where);

		$(event.target).contents().find("head").append(`
			<style>
			button.avtt-roll-button,
			.ct-sidebar__inner .integrated-dice__container,
			.ct-sidebar__inner .avtt-roll-button{
			      /* lifted from DDB encounter stat blocks  */
			      color: var(--theme-contrast, #b43c35);
			      background: transparent !important;
			      border: 1px solid var(--theme-color, #b43c35);
			      border-radius: 4px;
			      background-color: #fff;
			      white-space: nowrap;
			      font-family: Roboto Condensed,Open Sans,Helvetica,sans-serif;
			      letter-spacing: 1px;
			      padding: 1px 4px 0;	       
			}
			.ct-sidebar__inner .integrated-dice__container, .ct-sidebar__inner .avtt-roll-button{
			    font-size:12px;
			    line-height:10px;
			    padding:2px 2px 1px 2px;
			}
      .ct-sidebar__inner .stat-block .avtt-roll-button{
          font-size:15px;
          line-height:15px;
          font-weight: unset;
      }
      .ct-sidebar__inner [class*='ddbc-creature-block'] .avtt-roll-button{
          /* lifted from DDB encounter stat blocks  */
          color: #b43c35 !important;
          background: #fff !important;
          border: 1px solid #b43c35 !important;
          line-height:unset !important;
          font-size:unset !important;
          padding: 1px 4px 0 !important;  
      }
			.MuiPaper-root {
				padding: 0px 16px;
				width: 100px;
			}
			.MuiListItemText-root {
				flex: 1 1 auto;
				min-width: 0;
				margin-top: 4px;
				margin-bottom: 4px;
			}
			.MuiButtonBase-root {
				width: 100%;
			}
			html body#site.body-rpgcharacter-sheet{
				background-position: center 93px !important;
			}
			#site #site-main{
				padding-top: 0px !important;
			}
			.ct-character-sheet-mobile__header{
				top: 0px !important; 
			}
			#mega-menu-target,
			.site-bar,
			.page-header,
			.homebrew-comments,
			.mega-menu__fallback{
				display:none !important;
			}

			@media (min-width: 1200px){
				html body#site.body-rpgcharacter-sheet{
					background-position: center 116px !important
				}
			}
			</style>
		`);
		noisy_log("removing headers");

		if (window.JOINTHEDICESTREAM) {
			joinDiceRoom();
		}


		setTimeout(function() {
			$("#sheet").find("iframe").each(function() {
				// we've removed some header stuff, so move the background image up to remove the dead space
				$(this.contentDocument.body).css("background-position-y", "90px");
			})
		}, 1000);
	});

	$("#sheet").find("button").css('display', 'inherit');
	// reload if there have been changes
	if(iframe.attr('data-changed') == 'true')
	{
		iframe.attr('data-changed','false');
		iframe.attr('src', function(i, val) { return val; });
	}
	return container;
}

/**
 * Closes and unloads the character sheet window.
 */
function close_player_sheet()
{
	let container = $("#sheet");
	container.removeClass("open");
	let iframe = container.find("iframe");
	let sheet_url = iframe.attr('data-sheet_url');
	iframe.attr('data-sheet_url', '');
	iframe.attr('src', '');
	iframe.off("load");
	if(window.DM) {
		window.MB.sendMessage("custom/myVTT/unlock", { player_sheet: sheet_url });
	} else {
		if(window.STREAMTASK){
			clearInterval(window.STREAMTASK);
			window.STREAMTASK=false;
		}
		window.MB.sendMessage("custom/myVTT/player_sheet_closed", { player_sheet: window.PLAYER_SHEET });
	}
	if (window.character_sheet_observer) {
		window.character_sheet_observer.disconnect();
		delete window.character_sheet_observer;
	}
	if(!window.DM && !is_spectator_page()){
		observe_character_sheet_changes($('#site-main, .ct-sidebar__portal'));
	}
}
/**
 * Waits for a global variable to be set.
 * Then triggers the callback function.
 * @param {String} name a global variable name
 * @param {Function} callback
 */
function whenAvailable(name, callback) {
	let interval = 1000; // ms
	setTimeout(function () {
		if (window[name]) {
			callback(window[name]);
		} else {
			whenAvailable(name, callback);
		}
	}, interval);
}



/**
 * Check if all players have the same AboveVTT version.
 * @returns Number - latest version seen
 */
function check_versions_match() {
	let  latestVersionSeen = 0.0;
	let  oldestVersionSeen = 1000.0;

	$.each(window.CONNECTED_PLAYERS, function(key, value) {
		latestVersionSeen = Math.max(latestVersionSeen, value);
		oldestVersionSeen = Math.min(oldestVersionSeen, value);
	});

	if (latestVersionSeen != oldestVersionSeen) {
		let  alertMsg = 'Not all players connected to your session have the same AboveVTT version (highest seen v' + latestVersionSeen + ', lowest seen v' + oldestVersionSeen + ').\nFor best experience, it is recommended all connected players and the DM run the latest AboveVTT version.\n\n';
		for (const [key, value] of Object.entries(window.CONNECTED_PLAYERS)) {
			alertMsg += (key == 0 ? "The DM" : "Player DDB character ID " + key) + " is running AboveVTT v" + value + "\n";
		}

		// alert(alertMsg); // we can re-enable this later if we want to, but it's been off for dozens of versions, so we probably don't need it.
		console.warn(alertMsg);
	}

	return latestVersionSeen;
}


/**
 * Check if all connected users are on a version that is greater than or equal to `versionString`
 * @returns {Boolean}
 */
function is_supported_version(versionString) {
	return window.AVTT_VERSION >= versionString;
}

/**
 * Initializes the sidebar on the character page.
 *
 * DDB loads the page in an async modular fashion.
 * We use this to determine if we need to call other initialization functions during this process.
 * As they are injecting things, we need to adjust the UI in the sidebar.
 * This will loop until everything is loaded and adjusted to our liking.
 * @returns void
 */
function init_character_page_sidebar() {

	if ($(".ct-sidebar__portal").length == 0) {
		// not ready yet, try again in a second
		setTimeout(function() {
			init_character_page_sidebar();
		}, 1000);
		return;
	}
	// Open the gamelog, and lock it open
	if(window.showPanel == undefined || window.showPanel == true)
		getGameLogButton().click()
	$(".ct-sidebar__control--unlock, [class*='styles_controls'] [aria-label='Unlocked']").click();

	$("#site-main").css({"display": "block", "visibility": "hidden"});
	$(".dice-rolling-panel").css({"visibility": "visible"});
	$("#mega-menu-target").hide();
	$(".ct-character-header-desktop").css({
		"background": "rgba(0,0,0,.85)"
	});

	$("div.sidebar").parent().css({"display": "block", "visibility": "visible"});
	$(".ct-sidebar__control--unlock, [class*='styles_controls'] [aria-label='Unlocked']").click();
	$("div.sidebar").parent().css({"display": "block", "visibility": "visible"});
	$(".ct-sidebar__pane-top").hide();
	$(".ct-sidebar__pane-bottom").hide();
	$(".ct-sidebar__pane-gap").hide();


	$(".ct-sidebar__inner [class*='styles_content']").css({"border": "none", "padding-bottom": "0px"});
	$(".ct-sidebar__portal").css({
		"right": "0px",
		"position": "fixed",
		"bottom": "0px",
		"top": "0px",
		"z-index": 5
	});
	$(".ct-sidebar").css({ "right": "0px", "top": "0px", "bottom": "0px" });
	$(".ct-sidebar__portal .ct-sidebar .ct-sidebar__inner .ct-sidebar__controls .avtt-sidebar-controls").css("display", "flex")

	$(".ct-sidebar__inner").off("click.setCondition").on("click.setCondition", ".set-conditions-button", function(clickEvent) {
		let conditionName = $(clickEvent.target).parent().find("span").text();
		click_condition(conditionName, false);
	});	
	$(".ct-sidebar__inner").off("click.removeCondition").on("click.removeCondition", ".remove-conditions-button", function(clickEvent) {
		let conditionName = $(clickEvent.target).parent().find("span").text();
		click_condition(conditionName);
	});
	$(".ct-character-header-info__content").on("click", function(){
		setTimeout(function(){
			$(".ct-pane-menu__item:contains('Manage Character & Levels')").replaceWith($(".ct-pane-menu__item:contains('Manage Character & Levels')").clone());
			$(".ct-pane-menu__item:contains('Manage Character & Levels')").off().on("click", function(){
				$("a.ct-character-header-desktop__builder-link")[0].click();
			});
		}, 1000)
	});

	init_controls();
	init_sheet();
	inject_chat_buttons();
	init_zoom_buttons();
	monitor_character_sidebar_changes();
}

/**
 * Monitor gamelog.
 *
 * when we play on the character sheet, we need to monitor for gamelog changes because DDB swaps it out frequently.
 * Any time they do that, we need to react to those changes.
 */
function monitor_character_sidebar_changes() {
	getGameLogButton().click(function(event) {
		if (event.originalEvent !== undefined) {
			// the user actually clicked the button. Make sure we switch tabs
			$("#switch_gamelog").click();
		}
	});
}





const SIDEBAR_MIN_WIDTH = 340;
const SIDEBAR_MAX_WIDTH = 600;

function get_sidebar_width() {
	const stored = get_avtt_setting_value('sidebarWidth');
	const n = parseInt(stored, 10);
	return (!isNaN(n) && n >= SIDEBAR_MIN_WIDTH && n <= SIDEBAR_MAX_WIDTH) ? n : SIDEBAR_MIN_WIDTH;
}

function apply_sidebar_width(newWidth) {
	newWidth = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, parseInt(newWidth, 10) || SIDEBAR_MIN_WIDTH));
	document.documentElement.style.setProperty('--sidebar-width', newWidth + 'px');
	const widthStr = is_sidebar_visible() ? newWidth + 'px' : '0px';
	$('canvas.dice-rolling-panel__container, .roll-mod-container').css('--sidebar-width', widthStr);
	$('canvas.streamer-canvas').css('--sidebar-width', widthStr);
	if (is_characters_page()) {
		// On the characters page, .ct-sidebar__portal must stay at width:100% (see abovevtt.css ~6464)
		// so popovers/menus position correctly. The visible sidebar inside it is sized via the
		// --sidebar-width CSS var on .ct-sidebar[class*='styles_sidebar'] [class*='styles_content'].
		$(".ct-sidebar__portal").css("width", "");
	} else {
		$(".sidebar--right").css("width", newWidth + "px");
		$(".ct-sidebar__pane-content").css("width", newWidth + "px");
	}
	$(".sidebar__controls").width(newWidth);
	const zoomOffset = $("#zoom_buttons").data("zoom-offset");
	if (zoomOffset !== undefined) {
		$("#zoom_buttons").css("right", (newWidth + zoomOffset) + "px");
	}
	if (is_characters_page()) {
		reposition_player_sheet();
	}
	window.dispatchEvent(new Event('resize'));
}

function init_sidebar_resize_handle() {
	$('#avtt-sidebar-resize-handle').remove();
	const handle = $('<div id="avtt-sidebar-resize-handle"></div>');
	$('body').append(handle);

	let startX, startWidth;

	handle.on('mousedown', function(e) {
		e.preventDefault();
		startX = e.clientX;
		startWidth = get_sidebar_width();
		$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet")
			.append($('<div class="iframeResizeCover"></div>'));

		$(document).on('mousemove.sidebarResize', function(e) {
			const delta = startX - e.clientX;
			const newWidth = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, startWidth + delta));
			document.documentElement.style.setProperty('--sidebar-width', newWidth + 'px');
			if (!is_characters_page()) {
				$(".sidebar--right").css("width", newWidth + "px");
				$(".ct-sidebar__pane-content").css("width", newWidth + "px");
			}
			$(".sidebar__controls").width(newWidth);
			$('canvas.dice-rolling-panel__container, .roll-mod-container').css('--sidebar-width', newWidth + 'px');
			$('canvas.streamer-canvas').css('--sidebar-width', newWidth + 'px');
			const zoomOffset = $("#zoom_buttons").data("zoom-offset");
			if (zoomOffset !== undefined) {
				$("#zoom_buttons").css("right", (newWidth + zoomOffset) + "px");
			}
		});

		function cleanupSidebarDrag() {
			$(document).off('mousemove.sidebarResize');
			$(window).off('mouseup.sidebarResize blur.sidebarResize');
			$('.iframeResizeCover').remove();
		}

		$(window).one('mouseup.sidebarResize', function(e) {
			cleanupSidebarDrag();
			const delta = startX - e.clientX;
			const newWidth = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, startWidth + delta));
			set_avtt_setting_value('sidebarWidth', newWidth);
		});

		$(window).one('blur.sidebarResize', function() {
			cleanupSidebarDrag();
			const cssVarWidth = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--sidebar-width'));
			const currentWidth = Math.max(SIDEBAR_MIN_WIDTH, Math.min(SIDEBAR_MAX_WIDTH, cssVarWidth || SIDEBAR_MIN_WIDTH));
			set_avtt_setting_value('sidebarWidth', currentWidth);
		});
	});
}

/**
 * Initializes the user interface.
 */
function init_ui() {
	noisy_log("init_ui");

	// On iOS make sure browser zoom is zero-d out
	if (isIOS()) { //might also be useful on other mobile. not sure.
		const meta = document.createElement('meta');
		meta.name = "viewport";
		meta.content = "width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no";
		document.getElementsByTagName('head')[0].appendChild(meta);
	}
	
	window.VTTMargin = 1000;

	// ATTIVA GAMELOG
	$(".glc-game-log").addClass("sidepanel-content");
	$(".sidebar").css("z-index", 9999);
	// $(".ct-sidebar__control").width(340);
	$("body").css("overflow", "scroll");
	$('#lightbox, #lightboxOverlay').remove();
	apply_sidebar_width(get_sidebar_width());
	init_sidebar_resize_handle();

	inject_chat_buttons();

	$("#site").append(`
		<script type="text/javascript" src="/content/1-0-2027-0/js/libs/lightbox2/dist/js/lightbox.min.js"></script>
        <link rel="stylesheet" href="/content/1-0-2027-0/js/libs/lightbox2/dist/css/lightbox.min.css">
	`);

	const background = $("<img id='scene_map' class='TLA'/>");
	background.css("z-index", "10");
	
	const drawOverlayUnderFogDarkness = $("<canvas id='draw_overlay_under_fog_darkness' class='TLA'></canvas>");
	drawOverlayUnderFogDarkness.css("z-index", "11");

	const mapItems = $("<div id='map_items' class='TLA'/>");
	mapItems.css("z-index", "11");

	const tokenMapItems = $("<div id='token_map_items' class='TLA'/>")
	tokenMapItems.css("z-index", "12");
	
	const mapContainer = $("<div id='scene_map_container' class='TLA'/>");

	lightContainer = $("<div id='light_container' class='TLA'/>");
	lightContainer.css("bottom", "0");
	lightContainer.css("right", "0");

	const drawOverlay = $("<canvas id='draw_overlay' class='TLA'/>");
	drawOverlay.css("z-index", "22");

	const lightOverlay = $("<canvas id='light_overlay' class='TLA'/>");
	lightOverlay.css("z-index", "9");
	lightOverlay.css("mix-blend-mode", "lighten");

	const outer_light_container = $("<div id='outer_light_container' class='TLA'/>");
	outer_light_container.css("z-index", "9");
	outer_light_container.css("width", "100%");
	outer_light_container.css("height", "100%");


	const textDiv = $("<div id='text_div' class='TLA'/>");
	textDiv.css({ "z-index": "20" });	

	const grid_svg_underlay = $("<div id='grid_svg_underlay' class='grid-svg-tile'/>");
	grid_svg_underlay.css("z-index", "11");	//over map but under mapdrawing
	const grid = $("<div id='grid_svg_overlay' class='grid-svg-tile'/>");
	grid.css("display", "var(--grid-overlay-on)");
	const grid_svg_overlay_container = $("<div id='grid_svg_overlay_container' class='TLA'/>")
	grid_svg_overlay_container.css({ 
		"transform": "scale(var(--scene-scale))", 
		"transform-origin": "top left",
		"pointer-events": "none",
		"z-index": "22"
	});

	grid_svg_overlay_container.append(grid);
	//change the wizbox styling here
	const wizbox = $(
`<svg id="wizbox" class="TLA" style="display: block; width: 100%; height: 100%;" xmlns="http://www.w3.org/2000/svg">
        <style>
            .grid-box {
                fill: none;
                stroke: #ff0000;
                stroke-width: min(5px, calc(1px / var(--window-zoom)));
				stroke-dasharray:5, 5;
                vector-effect: non-scaling-stroke;
                transition: fill 0.2s;
            }
        </style>
        <defs>
            <polygon id="wiz-hex" class="grid-box" 
                     points="0,-1 0.866,-0.5 0.866,0.5 0,1 -0.866,0.5 -0.866,-0.5" />
        </defs>
        <g id="wizbox-grid" visibility="hidden">
            <path class="grid-box" d="M 0 0 L 0 1 L 1 1 L 1 0 L 0 0 M 0.33 0 L 0.33 1 M 0.67 0 L 0.67 1 M 0 0.33 L 1 0.33 M 0 0.67 L 1 0.67"/>
        </g>
        <g id="wizbox-hex" visibility="hidden">
            <use href="#wiz-hex" x="0" y="0" />
            <use href="#wiz-hex" transform="translate(0, -1.5) translate(0.866, 0)" /> <use href="#wiz-hex" transform="translate(0.866, 1.5)" />  <use href="#wiz-hex" transform="translate(-0.866, 1.5)" /> <use href="#wiz-hex" transform="translate(-1.732, 0)" />   <use href="#wiz-hex" transform="translate(-0.866, -1.5)" /><use href="#wiz-hex" transform="translate(1.732, 0)" />    </g>
    </svg>
`
	);
	wizbox.css("z-index", "19");

	//Set up drag box, select box and rotation grabbers
	const dragSelectBox = $(
     `<svg id="dragbox" xmlns="http://www.w3.org/2000/svg">
        <g id="dragbox-region">
            <g id="dragbox-rect" visibility="hidden"> 
            <path id="dragbox-rect1" d="M 0 0 L 0 1 M 1 0 L 1 1 M 0 0 L 1 0 M 0 1 L 1 1"  class="drag-box-b"/>
            <path id="dragbox-rect2" d="M 0 0 L 0 1 M 1 0 L 1 1 M 0 0 L 1 0 M 0 1 L 1 1"  class="drag-box-w"/>
            </g>
            <rect id="selbox-rect" class="sel-box" visibility="hidden" x="0" y="0" width="1" height="1" rx="0.01" />
        
		
		</g>
      </svg>`);

	const rotDragbox = $(
		`<svg id="rotDragbox" xmlns="http://www.w3.org/2000/svg">
			<g id="rot-grab" class="grabber" visibility="hidden"> <g class="grabber-icon-c">
				<circle fill="#ced9e080" cx="12.5" cy="12.5" r="12.5" />
				<path d="M12.5,17.125 c-2.59,0-4.695-2.1-4.695-4.697
				c0-2.592,2.102-4.695,4.695-4.695 c2.595,0,4.697,2.103,4.697,4.695 C17.197,15.025,15.095,17.125,12.5,17.125z
				M24.75,12.5 c0,0-6.147-6.637-12.25-6.637 C6.397,5.863,0.25,12.5,0.25,12.5 s6.147,6.635,12.25,6.635
				c3.26,0,6.53-1.892,8.872-3.655 M12.5,10.127 c-1.27,0-2.3,1.033-2.3,2.302 c0,1.267,1.033,2.302,2.3,2.302
				c1.27,0,2.302-1.033,2.302-2.302 C14.802,11.16,13.77,10.127,12.5,10.127z" />
			</g></g>
			<g id="group-rot-grab" class="grabber" visibility="hidden"> <g class="grabber-icon-r">
				<circle fill="#ced9e080" cx="12.5" cy="12.5" r="12.5" />
				<g id="aoeRotateSvg" transform="translate(3,1) scale(2.2)">
					<polygon points="1.22 8.06 3.17 1.94 7.43 6.74 1.22 8.06" style="fill: #ced9e080; stroke: #000; stroke-miterlimit: 10;"/>
					<g>
						<path d="M1.22,8.78c-.06,0-.12,0-.18-.02-.19-.05-.34-.17-.44-.33-.1-.17-.12-.36-.07-.55.08-.32.37-.54.7-.54.06,0,.12,0,.18.02.19.05.34.17.44.33.1.17.12.36.07.55-.08.32-.37.54-.7.54Z" style="fill: #000;"/>
						<path d="M1.22,7.84s.04,0,.06,0c.12.03.19.15.16.27-.03.11-.13.17-.21.17-.02,0-.04,0-.06,0-.12-.03-.19-.15-.16-.27.03-.11.13-.17.21-.17M1.22,6.84c-.54,0-1.04.36-1.18.91-.17.65.22,1.32.87,1.49.1.03.21.04.31.04.54,0,1.04-.36,1.18-.91.17-.65-.22-1.32-.87-1.49-.1-.03-.21-.04-.31-.04h0Z" style="fill: #000;"/>
					</g>
					<g>
						<path d="M8.6,5.11c-.24-2.24-1.49-3.65-3.73-4.23" style="fill: none; stroke: #000; stroke-linecap: round; stroke-linejoin: round;"/>
						<polygon points="9.55 4.78 8.63 6.55 7.55 4.87 9.55 4.78" style="fill: #000;"/>
						<polygon points="5.34 0 3.45 .64 4.96 1.96 5.34 0" style="fill: #000;"/>
					</g>
				</g>
				<g id="groupRotateSvg">
					<path d="M12.499 14.453 Q11.693 14.453 11.12 13.88 q-0.573-0.574-0.573-1.38
					Q10.547 11.693 11.121 11.12 q0.574-0.573 1.38-0.573 Q13.307 10.547 13.88 11.121 q0.573 0.574 0.573 1.38
					Q14.453 13.307 13.879 13.88 q-0.574 0.573-1.38 0.573 Z M12.5 21.875 q-3.906 0-6.641-2.747 T3.125 12.474
					h1.563 q0 3.255 2.278 5.547 T12.5 20.313 q3.264 0 5.539-2.274 Q20.313 15.765 20.313 12.5 t-2.274-5.539
					Q15.765 4.688 12.5 4.688 q-1.797 0-3.359 0.794 T6.406 7.63 h2.709 v1.563 H3.698 V3.776 h1.563 v2.76
					q1.38-1.615 3.261-2.513 T12.5 3.125 q1.953 0 3.659 0.742 t2.969 2.005 q1.263 1.263 2.005 2.969 T21.875 12.5
					q0 1.953-0.742 3.659 t-2.005 2.969 q-1.263 1.263-2.969 2.005 T12.5 21.875 Z"/>
				</g>
			</g>
		</svg>		
		`
	)

	const walls = $("<canvas id='walls_layer' class='TLA'/>");
	walls.css("z-index", "19");

	const elev = $("<canvas id='elev_overlay' class='TLA'/>");
	elev.css("z-index", "23");

	const weather = $("<canvas id='weather_overlay' class='TLA'/>");
	weather.css("z-index", "55");

	const weatherLight = $("<canvas id='weather_light' class='TLA'/>");
	weatherLight.css("z-index", "25");

	const fog = $("<canvas id='fog_overlay' class='TLA'/>");
	fog.css("z-index", "21");


	const rayCasting = $("<canvas id='raycastingCanvas' class='TLA'/>");
	rayCasting.css("z-index", "22");

	// this overlay sits above other canvases, but below tempOverlay
	// when peers stream their rulers, this canvas is where we draw them
	const peerOverlay = $("<canvas id='peer_overlay' class='TLA'/>");
	peerOverlay.css("z-index", "15"); // below fog

	// this overlay sits above all other canvases
	// we draw to this and then bake the image into the corresponding
	// canvas, based on the drawing function
	const tempOverlay = $("<canvas id='temp_overlay' class='TLA'/>");
	tempOverlay.css("z-index", "25");
	
	const captureMouse = $("<div id='capture_mouse' class='TLA'/>");
	captureMouse.css({
		"z-index": "25",
		"transform": "scale(var(--scene-scale))",
		"transform-origin": "top left"
	});
	const darknessLayer = $("<div id='darkness_layer' class='TLA'/>");

	captureMouse.dblclick(function(e) {
		if(window.DRAWFUNCTION != 'select')
			return;
		e.preventDefault();

		let  mousex = Math.round((e.pageX - window.VTTMargin) * (1.0 / window.ZOOM));
		let  mousey = Math.round((e.pageY - window.VTTMargin) * (1.0 / window.ZOOM));

		noisy_log("mousex " + mousex + " mousey " + mousey);

		data = {
			x: mousex,
			y: mousey,
			from: window.PLAYER_NAME,
			dm: window.DM,
			color: color_for_player_id(my_player_id()),
			center_on_ping: $('#ping_center .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')
		}

		set_pointer(data,true);

		window.MB.sendMessage("custom/myVTT/pointer", data)
	});

	// AVOID ANNOYING TEXT SELECTIONS


	/*fog.on("",function(){
	//	if(!$("#select-button").hasClass("button-enabled"))
		//	deselect_all_tokens();
	});*/
	fog.on("mousedown", function(e) {
		if (e.button == 0 && shiftHeld == false) {
			deselect_all_tokens();
		}
	});

	window.ZOOM = 1.0;

	
	const VTT = $(`<div id='VTT' class="TLA"'/>`);

	//VTT.css("margin-left","200px");
	//VTT.css("margin-top","200px");
	//VTT.css("padding-right","400px");
	//VTT.css("padding-bottom","400px");

	VTT.append($("<div id='tokens' class='TLA'/>")); //(40)
	VTT.append(mapContainer);
	VTT.append(peerOverlay);
	VTT.append(drawOverlayUnderFogDarkness);
	VTT.append(grid_svg_overlay_container);
	VTT.append(textDiv, captureMouse, dragSelectBox, rotDragbox);
	mapItems.append(tokenMapItems);
	mapItems.append(grid_svg_underlay);
	mapContainer.append(outer_light_container);
	mapContainer.append(mapItems);
	if (window.DM) grid_svg_overlay_container.append(wizbox);
	mapContainer.append(darknessLayer);
	mapContainer.append(tempOverlay, drawOverlay, fog, walls, elev, weather);
	outer_light_container.append(rayCasting);
	outer_light_container.append(lightContainer);
	lightContainer.append(lightOverlay, weatherLight);


	mapItems.append(background);
	mapItems.append(drawOverlayUnderFogDarkness);

	wrapper = $("<div id='VTTWRAPPER' class='TLA'/>");
	wrapper.css("margin-left", `${window.VTTMargin}px`);
	wrapper.css("margin-top", `${window.VTTMargin}px`);
	wrapper.css("padding-right", "200px");
	wrapper.css("padding-bottom", "200px");


	wrapper.append(VTT);
	$("body").append(wrapper);

	black_layer = $("<div id='black_layer' class='TLA'/>");
	black_layer.css("background", "black");
	black_layer.css("opacity", "0");
	$("body").append(black_layer);
	black_layer.animate({ opacity: "1" }, 1000);
	black_layer.css("z-index", "1");
	black_layer.off('contextmenu').on('contextmenu', function(e){
		e.preventDefault();
	})

	init_controls();
	init_sheet();
	
	window.WaypointManager = new WaypointManagerClass();

	find_and_set_player_color();
	configure_peer_manager_from_settings();
	

	$(".sidebar__pane-content").css("background", "rgba(255,255,255,1)");


	init_buttons();
	init_zoom_buttons();
	init_combat_tracker();

	token_menu();
	
	install_grabbers(); //do it once instead of every time
	// EXPERIMENTAL DRAG TO MOVE
	let  curDown = false,
		curYPos = 0,
		curXPos = 0;

	let scrollRequested = false;
	const throttleScroll = throttle((scrollOptions) => {
		if(scrollRequested)
			return;
		scrollRequested = true;
		requestAnimationFrame(function(){
			window.scrollTo(scrollOptions);
			scrollRequested = false; 
		})
	}, 1000/240);
	// Function separated so it can be dis/enabled
	function mousemove(m) {
		if (curDown) {
			let scrollOptions = {
				left: window.scrollX + curXPos - m.pageX,
				top: window.scrollY + curYPos - m.pageY,
				behavior: "instant"
			}
			throttleScroll(scrollOptions);
		}
	}

	// Function separated so it can be dis/enabled
	function mousedown(m) {
		// CONTROLLA SE FA CASINIIIIIIIIIIIIIIII
		curYPos = m.pageY;
		curXPos = m.pageX;
		if (m.button == 2) { // ONLY THE RIGHT CLICK
			if($(m.target).closest($(".context-menu-root")).length>0 ) // AVOID RIGHT CLICK TRAP
				return;
			curDown = true;
			$("#VTT, #black_layer").css("cursor", "grabbing");
			//cover iframes so you can drag through windows
			const openDraggables = $("#resizeDragMon");
			if (openDraggables.find('iframe').length>0) {
				// iframes yoink the right-click drag when you're moving the map. The non-iframe stat blocks don't need to worry about this
				openDraggables.append($('<div class="iframeResizeCover"></div>'));
			}
			$("#sheet").append($('<div class="iframeResizeCover"></div>'));
			//return false;
		}
		let modal = m.target.closest(".sidebar-modal");
		if(modal){
			window.MODALDOWN = true;
		}
		else{
			window.MODALDOWN = false;
		}
	}

	// Function separated so it can be dis/enabled
	function mouseup(event) {
		
		curDown = false;
		$("#VTT, #black_layer").css("cursor", "");

		if (sidebar_modal_is_open() && event.which === 1 && !window.MODALDOWN) {
			// check if the click was within the modal or within an element that we specifically don't want to close the modal
			let modal = event.target.closest(".sidebar-modal");
			let preventSidebarModalClose = event.target.closest(".prevent-sidebar-modal-close");
			if (!modal && !preventSidebarModalClose) {
				close_sidebar_modal();
			}
		}
		//remove iframe cover that prevents mouse interaction
		$('.iframeResizeCover').remove();
		let sidebarMonsterStatBlock = $("#monster-details-page-iframe");
		if (sidebarMonsterStatBlock.length > 0 && !event.target.closest("#monster-details-page-iframe")) {
			sidebarMonsterStatBlock.remove();
		}
		let sidebarMonsterFilter = $("#monster-filter-iframe");
		if (sidebarMonsterFilter.length > 0 && !event.target.closest("#monster-filter-iframe")) {
			close_monster_filter_iframe();
		}
		if (event.which === 1 && $(".sidebar-flyout").length > 0) {
			// check if the click was within the flyout
			let flyout = event.target.closest(".sidebar-flyout");
			let preventSidebarModalClose = event.target.closest(".prevent-sidebar-modal-close");
			if (!flyout && !preventSidebarModalClose) {
				remove_sidebar_flyout();
			}
		}
	}
	function set_paste_location(event){
		window.cursor_x = event.pageX;
		window.cursor_y = event.pageY;
	}
	function enable_paste_mouse_move(){
		document.addEventListener('mousemove', set_paste_location, { passive: true });
	}
	function disable_paste_mouse_move(){
		document.removeEventListener('mousemove', set_paste_location);
	}
	// Helper function to disable window mouse handlers, required when we
	// do token dragging operations with measure paths
	window.disable_window_mouse_handlers = function () {
		$(window.document).off("mousemove.mouseHandler", mousemove);
		$(window.document).off("mousedown.mouseHandler", mousedown);
		$(window.document).off("mouseup.mouseHandler", mouseup);
		disable_paste_mouse_move();
	}

	// Helper function to enable mouse handlers, required when we
	// do token dragging operations with measure paths
	window.enable_window_mouse_handlers = function () {
		$(window.document).on("mousemove.mouseHandler", mousemove);
		$(window.document).on("mousedown.mouseHandler", mousedown);
		$(window.document).on("mouseup.mouseHandler", mouseup);
		enable_paste_mouse_move();
	}

	window.enable_window_mouse_handlers();

	$("#temp_overlay, #capture_mouse").bind("contextmenu", function (e) {
		return false;
	});

	init_mouse_zoom()

	init_help_menu();
  	hide_or_unhide_scrollbar()
  

}

const DRAW_COLORS = ["#D32F2F", "#FB8C00", "#FFEB3B", "#9CCC65", "#039BE5",
					"#F48FB1", "#FFCC80", "#FFF59D", "#A5D6A7", "#81D4FA",
					"#3949AB", "#8E24AA", "#212121", "#757575", "#E0E0E0",
					"#7986CB", "#CE93D8", "#616161", "#BDBDBD", "#FFFFFF", "cPick"];

/**
 * Create and add tool buttons.
 * @returns void
 */
function init_buttons() {
	if ($("#fog_menu").length > 0) {
		return; // only need to do this once
	}
	let buttons = $(`<div class="ddbc-tab-options--layout-pill main-top-buttons"></div>`);
	$("body").append(buttons);

	buttons.append($("<button style='display:inline; width:75px;' id='select-button' data-name='Select (S)' class='drawbutton hasTooltip hideable ddbc-tab-options__header-heading' data-shape='rect' data-function='select'><spam class='button-text'><u>S</u>ELECT</span></button>"));

	init_ruler_menu(buttons);
	
	if (window.DM) {
		init_fog_menu(buttons)
		init_walls_menu(buttons)
		init_elev_menu(buttons)
		init_vision_menu(buttons)
	}
	init_draw_menu(buttons)

	if (window.DM) {
		init_text_button(buttons)
	}

	setup_aoe_button(buttons);
	handle_drawing_button_click();

	buttons.append("<button style='display:inline;width:75px' id='help_button' data-name='Help' class='drawbutton hideable hasTooltip ddbc-tab-options__header-heading'>HELP</button>");

	buttons.css("position", "fixed");
	buttons.css("top", '5px');
	buttons.css("left", '5px');
	buttons.css("z-index", '125000');

	// HIDE default SEND TO functiontality in the campaign page:

	$(".GameLogHeader_Container__36cXS").hide();


	

	init_keypress_handler();
}

/**
 * Create and add zoom controls.
 * @returns void
 */
function init_zoom_buttons() {

	if ($("#zoom_buttons").length > 0) {
		return;
	}
	let defaultValues = get_avtt_setting_value('quickToggleDefaults') || {};

	// ZOOM BUTTON
	let zoom_section = $("<div id='zoom_buttons' />");
	const youtube_controls_button = $(`<div id='youtube_controls_button' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Quick toggle youtube controls'></div>`);
	youtube_controls_button.click(function (event) {
		noisy_log("youtube_controls_button", event);
		const iconWrapper = $(event.currentTarget).find(".ddbc-tab-options__header-heading");
		if (iconWrapper.hasClass('ddbc-tab-options__header-heading--is-active')) {
			iconWrapper.removeClass('ddbc-tab-options__header-heading--is-active');
			$('#scene_map_container canvas, #capture_mouse').css('pointer-events', '');
		} else {
			iconWrapper.addClass('ddbc-tab-options__header-heading--is-active');
			$('#scene_map_container canvas, #capture_mouse').css('pointer-events', 'none');
		}
	});	
	youtube_controls_button.append(`<div class="ddbc-tab-options__header-heading"><span style="font-size: 20px;" class="material-symbols-outlined">video_settings</span></div>`);
	
	zoom_section.append(youtube_controls_button);
	if(window.DM) {
		
		const dm_screen_button = $(`<div id='dm_screen_button' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Open DM Screen'> 
			<div class="ddbc-tab-options__header-heading">
					<span class="material-symbols-outlined" style="font-size: 20px;">
						scrollable_header
					</span>
			</div></div>
			`);
		dm_screen_button.click(function (event) {
			noisy_log("dm_screen_button", event);
			const dmScreen = $(`#dmScreenDragContainer`);
			if (dmScreen.length > 0){
				dmScreen.show();
			}
			else{
				const dmScreenContainer = find_or_create_generic_draggable_window("dmScreenDragContainer", "DM Screen", false, true, '#dmScreenContainer', '90%', '90%', '5%', '5%', false, '', true)
				buildDMScreen(dmScreenContainer);
			}
		});
		zoom_section.append(dm_screen_button);

		const projector_toggle = $(`<div id='projector_toggle' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Quick toggle projector mode'></div>`);


		projector_toggle.click(function (event) {
			noisy_log("projector_toggle", event);
			const iconWrapper = $(event.currentTarget).find(".ddbc-tab-options__header-heading");
			if (iconWrapper.hasClass('ddbc-tab-options__header-heading--is-active')) {
				iconWrapper.removeClass('ddbc-tab-options__header-heading--is-active');
			} else {
				iconWrapper.addClass('ddbc-tab-options__header-heading--is-active');
			}
		});
		projector_toggle.append(`<div class="ddbc-tab-options__header-heading"><span style="font-size: 20px;" class="material-symbols-outlined">cast</span></div>`);
		if(defaultValues.projectorMode != undefined){
			projector_toggle.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.projectorMode)
		}
				
		const projector_zoom_lock = $(`<div id='projector_zoom_lock' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Quick toggle projector zoom lock'></div>`);
		projector_zoom_lock.click(function (event) {
			noisy_log("projector_toggle", event);
			const iconWrapper = $(event.currentTarget).find(".ddbc-tab-options__header-heading");
			if (iconWrapper.hasClass('ddbc-tab-options__header-heading--is-active')) {
				iconWrapper.removeClass('ddbc-tab-options__header-heading--is-active');
			} else {
				iconWrapper.addClass('ddbc-tab-options__header-heading--is-active');
			}
		});
		projector_zoom_lock.append(`<div class="ddbc-tab-options__header-heading" style='display: flex;align-content: center;align-items: center;justify-content: space-evenly;'>
			<span class="material-symbols-outlined" style='font-size: 14px;padding: 3px;'>
				lock
			</span>
			<span style="font-size: 38px;position: absolute;" class="material-symbols-outlined">
				expand_content
			</span>
		</div>`);
		if(defaultValues.projectorLock != undefined){
			projector_zoom_lock.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.projectorLock) 
		}

		zoom_section.append(projector_zoom_lock, projector_toggle);
		if (get_avtt_setting_value("projector")) {
			projector_toggle.toggleClass('enabled', true);
			projector_zoom_lock.toggleClass('enabled', true);
		}

		const cursor_ruler_toggle = $(`<div id='cursor_ruler_toggle' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Send Cursor/Ruler To Players'></div>`);
		cursor_ruler_toggle.click(function (event) {
			noisy_log("cursor_ruler_toggle", event);
			const iconWrapper = $(event.currentTarget).find(".ddbc-tab-options__header-heading");
			if (iconWrapper.hasClass('ddbc-tab-options__header-heading--is-active')) {
				iconWrapper.removeClass('ddbc-tab-options__header-heading--is-active');
				window.PeerManager.allowCursorAndRulerStreaming = false;
			} else {
				iconWrapper.addClass('ddbc-tab-options__header-heading--is-active');
				window.PeerManager.allowCursorAndRulerStreaming = true;
			}
		});
		cursor_ruler_toggle.append(`<div class="ddbc-tab-options__header-heading ddbc-tab-options__header-heading--is-active"><span style="font-size: 20px;" class="material-symbols-outlined">left_click</span></div>`);
		zoom_section.append(cursor_ruler_toggle);
		if (!get_avtt_setting_value("peerStreaming")) {
			cursor_ruler_toggle.css("display", "none");
		}
		if(defaultValues.rulerToPlayers != undefined){
			cursor_ruler_toggle.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.rulerToPlayers); 
			window.PeerManager.allowCursorAndRulerStreaming = defaultValues.rulerToPlayers;
		}

		const ping_center = $(`<div id='ping_center' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Center Player View on Pings'> 
		<div class="ddbc-tab-options__header-heading ddbc-tab-options__header-heading--is-active">
				<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" id="Capa_1" x="0px" y="0px" viewBox="0 0 19.877 19.877" style="enable-background:new 0 0 19.877 19.877; width:20px; height:20px;" xml:space="preserve">
		<g>
			<g>
				<path d="M9.938,3.403c-3.604,0-6.537,2.933-6.537,6.537s2.933,6.537,6.537,6.537s6.538-2.933,6.538-6.537    C16.476,6.336,13.542,3.403,9.938,3.403z M9.938,14.892c-2.73,0-4.952-2.222-4.952-4.952s2.222-4.952,4.952-4.952    c2.731,0,4.953,2.222,4.953,4.952S12.669,14.892,9.938,14.892z"/>
				<path d="M9.938,0.001C4.458,0.001,0,4.459,0,9.938s4.458,9.938,9.938,9.938    c5.481,0,9.939-4.458,9.939-9.938C19.877,4.459,15.419,0.001,9.938,0.001z M9.938,18.292c-4.606,0-8.353-3.746-8.353-8.353    c0-4.606,3.747-8.353,8.353-8.353s8.353,3.747,8.353,8.353C18.291,14.545,14.544,18.292,9.938,18.292z"/>
			</g>
		</g>
		</svg>
		</svg></div></div>
		`);
		ping_center.click(function(){
			if ($('#ping_center .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')) {
				$('#ping_center .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', false)
			} else {
				$('#ping_center .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', true)
			}
		});
		if(defaultValues.centerPing != undefined){
			ping_center.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.centerPing); 
		}

		let select_locked = $(`<div id='select_locked' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Toggle Locked Tokens Selectable'> 
		<div class="ddbc-tab-options__header-heading ddbc-tab-options__header-heading--is-active">
				<svg version="1.1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="20px" height="20px" x="0px" y="0px"
		 viewBox="0 0 24 24" style="enable-background:new 0 0 24 24;" xml:space="preserve">
			<style type="text/css">
				#select_locked .st0{fill:none;}
				#select_locked .st1{fill-rule:evenodd;clip-rule:evenodd;fill:#7f7f7f;}
			</style>
			<path d="M7,20.6c-0.5,0-0.9-0.2-1.2-0.5s-0.5-0.7-0.5-1.2v-8.3c0-0.5,0.2-0.8,0.5-1.2C6.1,9.1,6.5,8.9,7,8.9h0.8V7.3
				c0-1.2,0.4-2.1,1.2-2.9s1.8-1.2,3-1.2c1.2,0,2.2,0.4,3,1.2s1.2,1.8,1.2,2.9v1.7h0.8c0.5,0,0.9,0.2,1.2,0.5c0.3,0.3,0.5,0.7,0.5,1.2
				v8.3c0,0.5-0.2,0.8-0.5,1.2c-0.3,0.3-0.7,0.5-1.2,0.5H7z M7,18.9h10.1v-8.3H7V18.9z M12.1,16.4c0.5,0,0.9-0.2,1.2-0.5
				c0.3-0.3,0.5-0.7,0.5-1.2c0-0.5-0.2-0.8-0.5-1.2s-0.7-0.5-1.2-0.5c-0.5,0-0.9,0.2-1.2,0.5c-0.3,0.3-0.5,0.7-0.5,1.2
				c0,0.5,0.2,0.8,0.5,1.2C11.2,16.2,11.6,16.4,12.1,16.4z M9.5,8.9h5.1V7.3c0-0.7-0.2-1.3-0.7-1.8c-0.5-0.5-1.1-0.7-1.8-0.7
				c-0.7,0-1.3,0.2-1.8,0.7S9.5,6.6,9.5,7.3V8.9z M7,18.9v-8.3V18.9z"/>
			<g>
				<g>
					<g>
						<g>
							<g>
								<g>
									<rect x="-6" y="9" class="st0" width="15" height="6"/>
								</g>
								<rect x="1" y="9.4" class="st1" width="1.5" height="1.1"/>
								<rect x="1" y="11.4" class="st1" width="1.5" height="1.1"/>
								<rect x="1" y="13.4" class="st1" width="1.5" height="1.1"/>
							</g>
						</g>
						<g>
							<g>
								<g>
									<rect x="9" y="-6" class="st0" width="6" height="15"/>
								</g>
								<rect x="13.4" y="1" class="st1" width="1.1" height="1.5"/>
								<rect x="11.4" y="1" class="st1" width="1.1" height="1.5"/>
								<rect x="9.5" y="1" class="st1" width="1.1" height="1.5"/>
							</g>
						</g>
						<g>
							<g>
								<g>
									<rect x="15" y="9" class="st0" width="15" height="6"/>
								</g>
								<rect x="21.5" y="13.4" class="st1" width="1.5" height="1.1"/>
								<rect x="21.5" y="11.4" class="st1" width="1.5" height="1.1"/>
								<rect x="21.5" y="9.5" class="st1" width="1.5" height="1.1"/>
							</g>
						</g>
						<g>
							<g>
								<g>
									<rect x="9" y="15" class="st0" width="6" height="15"/>
								</g>
								<rect x="9.4" y="21.5" class="st1" width="1.1" height="1.5"/>
								<rect x="11.4" y="21.5" class="st1" width="1.1" height="1.5"/>
								<rect x="13.4" y="21.5" class="st1" width="1.1" height="1.5"/>
							</g>
						</g>
						<g>
							<rect x="0.9" y="5.5" class="st1" width="1.5" height="2.5"/>
							<polygon class="st1" points="0.9,1 0.9,3.5 2.4,3.5 2.4,2.5 3.4,2.5 3.4,1 				"/>
							<rect x="5.4" y="1" class="st1" width="2.5" height="1.5"/>
						</g>
						<g>
							<rect x="16" y="0.9" class="st1" width="2.5" height="1.5"/>
							<polygon class="st1" points="23,0.9 20.5,0.9 20.5,2.4 21.5,2.4 21.5,3.4 23,3.4 				"/>
							<rect x="21.5" y="5.4" class="st1" width="1.5" height="2.5"/>
						</g>
						<g>
							<rect x="21.6" y="16" class="st1" width="1.5" height="2.5"/>
							<polygon class="st1" points="23.1,23 23.1,20.5 21.6,20.5 21.6,21.5 20.6,21.5 20.6,23 				"/>
							<rect x="16.1" y="21.5" class="st1" width="2.5" height="1.5"/>
						</g>
						<g>
							<rect x="5.5" y="21.6" class="st1" width="2.5" height="1.5"/>
							<polygon class="st1" points="1,23.1 3.5,23.1 3.5,21.6 2.5,21.6 2.5,20.6 1,20.6 				"/>
							<rect x="1" y="16.1" class="st1" width="1.5" height="2.5"/>
						</g>
					</g>
				</g>
			</g>
			</svg>
		</div></div>
		`);
	
		select_locked.click(async function(){
			if ($('#select_locked .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')) {
				$('#select_locked .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', false)
				$('body').toggleClass('preventSelectDefinitelyNot', true);
				$('#tokens .lockedToken').draggable("disable");
				$('#tokens .lockedToken').removeClass("ui-state-disabled");	
			} else {
				$('#select_locked .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', true)
				$('body').toggleClass('preventSelectDefinitelyNot', false);
				$('#tokens .lockedToken').draggable("enable");
			}
		});
		if(defaultValues.selectLocked != undefined){
			select_locked.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.selectLocked); 
			$('body').toggleClass('preventSelectDefinitelyNot', !defaultValues.selectLocked);
			$('#tokens .lockedToken').draggable(!defaultValues.selectLocked ? "disable" : "enable");
			$('#tokens .lockedToken').toggleClass("ui-state-disabled", defaultValues.selectLocked);	
		}


		let pause_players = $(`<div id='pause_players' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Pause players'> 
		<div class="ddbc-tab-options__header-heading">
				<svg id='player-pause-svg' xmlns="http://www.w3.org/2000/svg" height="20" width="20"><path d="M11.583 15.833V4.167H15v11.666Zm-6.583 0V4.167h3.417v11.666Z"/></svg>
				<svg id='player-play-svg' xmlns="http://www.w3.org/2000/svg" height="20" width="20"><path d="M7 15.5v-11l8.5 5.5Zm1.521-5.521ZM8.5 12.75 12.75 10 8.5 7.25Z"/></svg>
		</div></div>
		`);

		pause_players.click(function(){
			pause_players.toggleClass('paused');
			window.MB.sendMessage("custom/myVTT/pausePlayer",{
				paused: pause_players.hasClass('paused')
			});
			if(pause_players.hasClass('paused')){
				let pausedIndicator = $(`
				<div class="dm-paused-indicator">
					<div class="paused-status-indicator__subtext">Game Paused for Players.</div>
					<svg class="beholder-dm-screen loading-status-indicator__svg animate" viewBox="0 0 285 176" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow:overlay;width:100%;position:relative;padding:0 10%;"><defs><path id="beholder-eye-move-path" d="M0 0 a 15 5 0 0 0 15 0 a 15 5 0 0 1 -15 0 z"></path><clipPath id="beholder-eye-socket-clip-path"><path id="eye-socket" fill-rule="evenodd" clip-rule="evenodd" d="M145.5 76c-8.562 0-15.5-7.027-15.5-15.694 0-8.663 6.938-1.575 15.5-1.575 8.562 0 15.5-7.088 15.5 1.575C161 68.973 154.062 76 145.5 76z"></path></clipPath></defs><g class="beholder-dm-screen__beholder"><path fill-rule="evenodd" clip-rule="evenodd" d="M145.313 77.36c-10.2 0-18.466-8.27-18.466-18.47 0-10.197 8.266-1.855 18.466-1.855 10.199 0 18.465-8.342 18.465 1.855 0 10.2-8.266 18.47-18.465 18.47m59.557 4.296l-.083-.057c-.704-.5-1.367-1.03-1.965-1.59a12.643 12.643 0 0 1-1.57-1.801c-.909-1.268-1.51-2.653-1.859-4.175-.355-1.521-.461-3.179-.442-4.977.007-.897.049-1.835.087-2.827.038-.995.079-2.032.053-3.194-.031-1.158-.11-2.445-.519-3.97a10.494 10.494 0 0 0-1.014-2.43 8.978 8.978 0 0 0-1.938-2.32 9.64 9.64 0 0 0-2.468-1.54l-.314-.137-.299-.114-.609-.212c-.382-.105-.787-.227-1.151-.298-1.495-.315-2.819-.383-4.065-.39-1.248-.004-2.407.087-3.534.2a56.971 56.971 0 0 0-3.18.44c-6.271.646-12.648 1.559-13.689-.837-1.079-2.487-3.35-8.058 3.115-12.19 4.076.154 8.141.347 12.179.62 1.461.098 2.914.212 4.36.34-4.614.924-9.314 1.7-14.019 2.43h-.015a2.845 2.845 0 0 0-2.388 3.066 2.84 2.84 0 0 0 3.088 2.574c5.125-.462 10.25-.973 15.416-1.696 2.592-.378 5.17-.776 7.88-1.42a29.7 29.7 0 0 0 2.108-.59c.181-.06.363-.117.56-.193.197-.072.378-.136.594-.227.208-.09.405-.17.643-.291l.345-.174.394-.235c.064-.042.124-.076.196-.125l.235-.174.235-.174.117-.099.148-.136c.098-.094.189-.189.283-.287l.137-.152a3.44 3.44 0 0 0 .166-.22c.114-.154.224-.317.318-.484l.072-.125.038-.064.042-.09a5.06 5.06 0 0 0 .367-1.154c.045-.308.06-.63.045-.944a4.322 4.322 0 0 0-.042-.458 5.19 5.19 0 0 0-.386-1.207 5.356 5.356 0 0 0-.499-.799l-.091-.117-.072-.083a5.828 5.828 0 0 0-.303-.318l-.155-.151-.083-.076-.057-.05a9.998 9.998 0 0 0-.503-.382c-.152-.102-.28-.178-.424-.265l-.205-.124-.181-.091-.36-.186a18.713 18.713 0 0 0-.643-.28l-.591-.23c-1.521-.538-2.853-.856-4.197-1.159a83.606 83.606 0 0 0-3.951-.772c-2.604-.45-5.185-.829-7.763-1.166-4.273-.564-8.531-1.029-12.785-1.46 0-.004-.004-.004-.004-.004a38.55 38.55 0 0 0-4.81-3.1v-.004c.397-.223.965-.424 1.688-.549 1.135-.208 2.551-.242 4.05-.185 3.024.11 6.366.59 10.022.662 1.832.02 3.781-.056 5.84-.56a12.415 12.415 0 0 0 3.081-1.188 10.429 10.429 0 0 0 2.702-2.135 2.841 2.841 0 0 0-3.774-4.205l-.208.152c-.825.594-1.76.87-2.956.942-1.188.068-2.566-.09-4.004-.367-2.907-.553-6.003-1.556-9.5-2.32-1.763-.371-3.644-.7-5.802-.73a16.984 16.984 0 0 0-3.455.298 13.236 13.236 0 0 0-3.774 1.333 13.065 13.065 0 0 0-3.376 2.615 14.67 14.67 0 0 0-1.646 2.154h-.004a41.49 41.49 0 0 0-8.436-.863c-1.518 0-3.017.079-4.489.238-1.79-1.563-3.444-3.198-4.833-4.913a21.527 21.527 0 0 1-1.4-1.903 15.588 15.588 0 0 1-1.094-1.893c-.606-1.241-.905-2.422-.893-3.22a3.38 3.38 0 0 1 .038-.55c.034-.155.06-.31.121-.446.106-.273.276-.534.571-.776.579-.496 1.681-.81 2.884-.689 1.207.114 2.487.629 3.615 1.476 1.135.848 2.111 2.044 2.868 3.444l.038.076a2.848 2.848 0 0 0 3.471 1.329 2.843 2.843 0 0 0 1.714-3.641c-.768-2.135-1.96-4.235-3.675-6.003-1.71-1.76-3.924-3.18-6.502-3.872a12.604 12.604 0 0 0-4.076-.416 11.248 11.248 0 0 0-4.284 1.128 10.405 10.405 0 0 0-3.702 3.054c-.499.655-.901 1.37-1.237 2.104-.318.73-.568 1.488-.731 2.237-.337 1.503-.356 2.96-.238 4.315.125 1.362.405 2.63.764 3.822.36 1.196.803 2.317 1.298 3.373a31.9 31.9 0 0 0 1.605 3.043c.458.768.935 1.506 1.427 2.233h-.004a39.13 39.13 0 0 0-4.515 2.384c-3.111-.344-6.2-.76-9.242-1.294-2.033-.364-4.043-.769-6.007-1.26-1.96-.485-3.876-1.045-5.662-1.726a24.74 24.74 0 0 1-2.528-1.102c-.772-.393-1.48-.829-1.987-1.234a4.916 4.916 0 0 1-.56-.507c-.02-.015-.03-.03-.046-.045.288-.28.761-.621 1.314-.905.719-.382 1.566-.711 2.456-.984 1.79-.556 3.762-.9 5.76-1.098l.046-.007a2.843 2.843 0 0 0 2.547-2.805 2.846 2.846 0 0 0-2.824-2.868c-2.301-.02-4.628.11-7.028.567-1.2.231-2.418.538-3.671 1.022-.628.246-1.26.526-1.911.901a10.12 10.12 0 0 0-1.96 1.446c-.648.62-1.307 1.438-1.757 2.524-.114.261-.197.56-.284.844a7.996 7.996 0 0 0-.166.909c-.061.609-.05 1.237.049 1.809.189 1.162.632 2.12 1.109 2.891a11.265 11.265 0 0 0 1.529 1.942c1.056 1.082 2.127 1.88 3.194 2.6a33.287 33.287 0 0 0 3.21 1.855c2.142 1.093 4.284 1.979 6.434 2.774a98.121 98.121 0 0 0 6.464 2.112c.511.147 1.018.291 1.529.435a36.8 36.8 0 0 0-4.458 7.089v.004c-1.908-2.014-3.876-3.997-6.022-5.931a52.386 52.386 0 0 0-3.471-2.888 31.347 31.347 0 0 0-2.028-1.408 17.575 17.575 0 0 0-2.574-1.378 11.177 11.177 0 0 0-1.888-.616c-.761-.16-1.73-.31-3.02-.107a6.543 6.543 0 0 0-1.007.254 6.508 6.508 0 0 0-2.79 1.84 6.7 6.7 0 0 0-.594.783c-.083.129-.174.269-.238.39a7.248 7.248 0 0 0-.681 1.692 9.383 9.383 0 0 0-.3 2.02c-.022.584 0 1.09.038 1.568.084.953.231 1.786.401 2.577l.39 1.764c.027.14.065.268.087.408l.057.428.121.855.065.428.033.443.072.886c.061.586.061 1.196.076 1.801.05 2.426-.11 4.92-.435 7.407a50.6 50.6 0 0 1-1.503 7.35c-.17.594-.367 1.17-.548 1.76a55.283 55.283 0 0 1-.632 1.684l-.352.791c-.061.129-.114.276-.178.39l-.193.356-.186.355c-.064.121-.129.246-.193.326-.129.185-.257.375-.378.575l-.303.485a2.813 2.813 0 0 0 4.462 3.387c.295-.322.59-.655.878-.988.155-.17.265-.333.382-.496l.349-.488.344-.492c.117-.166.2-.325.303-.492l.583-.98a53.92 53.92 0 0 0 1.018-1.964c.295-.659.61-1.321.89-1.984a58.231 58.231 0 0 0 2.69-8.114 58.405 58.405 0 0 0 1.51-8.493c.068-.73.152-1.454.167-2.203l.045-1.12.02-.56-.012-.568-.004-.205c.167.186.333.371.496.557 1.608 1.84 3.179 3.838 4.708 5.889a181.94 181.94 0 0 1 4.481 6.328c.14.2.311.428.477.617.284.33.594.62.924.874 0 .216.003.424.015.636-2.661 2.861-5.265 5.821-7.748 9.034-1.567 2.06-3.096 4.19-4.485 6.715-.685 1.267-1.347 2.645-1.854 4.363-.246.879-.454 1.851-.496 3.02l-.007.44.022.473c.012.159.02.314.038.477.023.166.05.337.076.503.113.666.333 1.385.65 2.07.16.337.356.67.557.992.212.299.44.613.681.878a8.075 8.075 0 0 0 1.54 1.328c1.05.697 2.04 1.06 2.938 1.31 1.79.466 3.292.519 4.723.507 2.842-.053 5.367-.48 7.853-.98 4.943-1.022 9.618-2.434 14.243-3.948a2.845 2.845 0 0 0 1.911-3.236 2.842 2.842 0 0 0-3.323-2.267h-.015c-4.648.878-9.322 1.635-13.864 1.965-2.252.155-4.511.208-6.46-.027a10.954 10.954 0 0 1-1.685-.322c.004-.015.012-.026.015-.037.133-.273.322-.606.534-.954.235-.36.477-.73.768-1.117 1.14-1.548 2.619-3.164 4.183-4.723a83.551 83.551 0 0 1 2.585-2.468 35.897 35.897 0 0 0 2.312 4.16c.125.2.261.405.397.602 3.747-.413 7.415-1.06 10.356-1.617l.037-.007a7.47 7.47 0 0 1 8.702 5.957 7.491 7.491 0 0 1-4.724 8.38C132.172 94.372 138.542 96 145.313 96c20.358 0 37.087-14.708 38.994-33.514.193-.05.386-.098.576-.144a23.261 23.261 0 0 1 2.354-.458c.726-.102 1.393-.14 1.847-.125.125-.004.193.015.299.012.03.003.064.007.098.007h.053c.008.004.015.004.027.004.106 0 .094-.019.09-.068-.007-.05-.022-.125.019-.117.038.007.125.083.216.26.087.19.186.443.269.761.079.33.159.69.219 1.102.129.806.216 1.745.307 2.725.091.984.178 2.02.306 3.1.262 2.138.682 4.435 1.533 6.683.837 2.245 2.154 4.406 3.812 6.15.825.871 1.725 1.655 2.66 2.336.943.677 1.919 1.26 2.911 1.782a2.848 2.848 0 0 0 3.641-.874 2.848 2.848 0 0 0-.674-3.966" fill="#0398F3"></path><g clip-path="url(#beholder-eye-socket-clip-path)"><circle cx="137.5" cy="60" r="7" fill="#1B9AF0"><animateMotion dur="2.3s" repeatCount="indefinite"><mpath xlink:href="#beholder-eye-move-path"></mpath></animateMotion></circle></g></g><g class="beholder-dm-screen__screen"><path fill="#EAEEF0" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="M76 76h136v97H76z"></path><path d="M218 170.926V74.282l64-35.208v96.644l-64 35.208zM70 171.026V74.318L3 38.974v96.708l67 35.344z" fill="#F3F6F9" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"></path></g></svg>
				</div>
			`);
				$("body").append(pausedIndicator);
			}
			else{
				$(".dm-paused-indicator").remove();
			}
		});
		let avttS3FileShare = $(`<div id='aboveFileHostButton' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='AVTT File Hosting'> 
		<div class="ddbc-tab-options__header-heading">
				<span class="material-icons button-icon">folder</span>
		</div></div>
		`);
		avttS3FileShare.click(launchFilePicker);

		zoom_section.append(avttS3FileShare, select_locked, ping_center, pause_players);

	}


	let grid_snap_drawings = $(`<div id='grid_snap_drawings' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Grid Snap Most Tools'> 
	<div class="ddbc-tab-options__header-heading">
			<span style="font-size: 20px;" class="material-symbols-outlined">
				rebase_edit
			</span>
	</div></div>
	`);
	$('#grid_snap_drawings .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', false)
	window.toggleDrawingSnap = false;
	grid_snap_drawings.click(async function(){
		if ($('#grid_snap_drawings .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')) {
			$('#grid_snap_drawings .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', false)
			window.toggleDrawingSnap = false;
		} else {
			$('#grid_snap_drawings .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', true)
			window.toggleDrawingSnap = true;
		}
	});
	if(defaultValues.snapTooltoGrid != undefined){
		grid_snap_drawings.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.snapTooltoGrid); 
		window.toggleDrawingSnap = defaultValues.snapTooltoGrid;
	}
	zoom_section.append(grid_snap_drawings)


	let selected_token_vision = $(`<div id='selected_token_vision' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='Selected Token Vision'> 
	<div class="ddbc-tab-options__header-heading">
			<svg version="1.1" id="selectedEyeSVG" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="20px" height="20px" x="0px" y="0px"
				 viewBox="0 0 800 800" style="enable-background:new 0 0 800 800;" xml:space="preserve">
			<style type="text/css">
				#selected_token_vision .st0{fill:none;stroke:#000000;stroke-width:20;stroke-linecap:square;stroke-miterlimit:10;}
				#selected_token_vision .st1{fill:none;stroke:#000000;stroke-width:20;stroke-linecap:square;stroke-miterlimit:10;stroke-dasharray:70,70;}
			</style>
			<g>
				<path d="M681.9,382.8l-59.7-58.3C563,266.7,484.1,235,399.9,235s-163,31.8-222.2,89.5L118,382.8c-13.3,14.5-5.1,30,0,34.5
					l59.7,58.3c59.1,57.7,138,89.5,222.2,89.5s163-31.8,222.2-89.5l59.7-58.3C686.6,412.8,695.7,397.9,681.9,382.8L681.9,382.8z
					 M399.9,482.4c-45.5,0-82.4-37-82.4-82.4s37-82.4,82.4-82.4s82.4,37,82.4,82.4S445.4,482.4,399.9,482.4z M169.4,400l42.1-41.1
					c31.9-31.2,70.6-53.4,113-65.4c-33.3,23.7-55,62.6-55,106.4s21.7,82.8,55,106.4c-42.4-12-81.1-34.2-113-65.3L169.4,400L169.4,400z
					 M588.5,441.1c-31.9,31-70.6,53.2-113,65.3c33.3-23.7,55-62.6,55-106.4c0-43.9-21.7-82.8-55-106.4c42.4,12,81.1,34.2,113,65.4
					l42,41.1L588.5,441.1L588.5,441.1z"/>
			</g>
			<g>
				<g>
					<polyline class="st0" points="750,715 750,750 715,750 		"/>
					<line class="st1" x1="645" y1="750" x2="120" y2="750"/>
					<polyline class="st0" points="85,750 50,750 50,715 		"/>
					<line class="st1" x1="50" y1="645" x2="50" y2="120"/>
					<polyline class="st0" points="50,85 50,50 85,50 		"/>
					<line class="st1" x1="155" y1="50" x2="680" y2="50"/>
					<polyline class="st0" points="715,50 750,50 750,85 		"/>
					<line class="st1" x1="750" y1="155" x2="750" y2="680"/>
				</g>
			</g>
			</svg>
	</div></div>
	`);



	selected_token_vision.click(function(){
		if ($('#selected_token_vision .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')) {
			$('#selected_token_vision .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', false)
			window.SelectedTokenVision = false;
		} else {
			$('#selected_token_vision .ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', true)
			window.SelectedTokenVision = true;
		}
		redraw_light();	
		if(window.DM && !window.SelectedTokenVision)
			do_check_token_visibility();
	});
	if(defaultValues.selectedTokenVision != undefined){
		selected_token_vision.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active', defaultValues.selectedTokenVision); 
		window.SelectedTokenVision = defaultValues.selectedTokenVision;
	}
	zoom_section.append(selected_token_vision);

	if(is_spectator_page()){
		const lockView = $(`<div id='lock_view_button' class='ddbc-tab-options--layout-pill hideable'><div class='ddbc-tab-options__header-heading hasTooltip button-icon' data-name='Lock View (Shift+K)'><span class='material-symbols-outlined md-16 button-icon'>visibility_lock</span></div></div>`);
		zoom_section.append(lockView);
		const resetPos = mydebounce(() => {
			change_zoom(window.lockViewPos.zoom);
			window.scrollTo({top: window.lockViewPos.scrollY, left: window.lockViewPos.scrollX, behavior: "smooth"});		
		}, 2000)
		lockView.off('pointerdown.lockView').on('pointerdown.lockView', (e) =>{
			const button = $(e.currentTarget);
			const enabled = button.find('.ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')
			button.find('.ddbc-tab-options__header-heading').toggleClass('ddbc-tab-options__header-heading--is-active')
			
			if(!enabled){
				window.lockViewPos = {
					scrollX: window.scrollX,
					scrollY: window.scrollY,
					zoom: window.ZOOM
				}
				$(window).off('scroll.resetToLockedPos').on('scroll.resetToLockedPos', resetPos);
				return;
			}
			
			delete window.lockViewPos;
			$(window).off('scroll.resetToLockedPos')
		})
	}

	const displayGridZoomConversion = window.EXPERIMENTAL_SETTINGS?.gridZoomConversion;
	const gridZoomConversion = $(`<div id='grid_zoom_conversion' style='${displayGridZoomConversion ? '' : 'display: none;'}' class='ddbc-tab-options--layout-pill hideable'><div class='ddbc-tab-options__header-heading hasTooltip button-icon' data-name='Set grid visual size to match stored size'><svg data-name="Layer 1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24.73 24.74">
  <g>
    <path d="M1.5,8.5c.15,0-1.39,0-1.24,0h.72" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="3.67" y1="8.5" x2="21.14" y2="8.5" style="fill: none; stroke: var(--font-color, #231f20); stroke-dasharray: 3.58 2.69; stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="22.48" y1="8.5" x2="24.48" y2="8.5" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
  </g>
  <g>
    <path d="M8.32.86c0,.15,0-.75,0-.6v1.34" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="8.32" y1="4.22" x2="8.32" y2="21.19" style="fill: none; stroke: var(--font-color, #231f20); stroke-dasharray: 3.48 2.61; stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="8.32" y1="22.49" x2="8.32" y2="24.49" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
  </g>
  <g>
    <line x1=".26" y1="16.68" x2="2.26" y2="16.68" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="4.79" y1="16.68" x2="21.22" y2="16.68" style="fill: none; stroke: var(--font-color, #231f20); stroke-dasharray: 3.37 2.53; stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="22.48" y1="16.68" x2="24.48" y2="16.68" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
  </g>
  <g>
    <line x1="16.31" y1=".27" x2="16.31" y2="2.27" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="16.31" y1="4.8" x2="16.31" y2="21.23" style="fill: none; stroke: var(--font-color, #231f20); stroke-dasharray: 3.37 2.53; stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
    <line x1="16.31" y1="22.49" x2="16.31" y2="24.49" style="fill: none; stroke: var(--font-color, #231f20); stroke-linecap: round; stroke-linejoin: round; stroke-width: .5px;"/>
  </g>
  <g>
    <line x1="5.07" y1="19.83" x2="1.13" y2="23.78" style="fill: none; stroke: var(--font-color, #231f20); stroke-miterlimit: 10;"/>
    <polygon points="1.34 21.17 1.34 23.57 3.74 23.57 2.72 24.58 .32 24.58 .32 22.19 1.34 21.17" style="fill: var(--font-color, #231f20);"/>
  </g>
  <g>
    <line x1="19.18" y1="5.42" x2="23.19" y2="1.41" style="fill: none; stroke: var(--font-color, #231f20); stroke-miterlimit: 10;"/>
    <polygon points="22.98 4.02 22.98 1.62 20.58 1.62 21.6 .6 24 .6 24 3 22.98 4.02" style="fill: var(--font-color, #231f20);"/>
  </g>
</svg></div></div>`);
	zoom_section.append(gridZoomConversion);
	gridZoomConversion.off('pointerdown.gridZoom').on('pointerdown.gridZoom', (e) =>{
		if(window.EXPERIMENTAL_SETTINGS?.gridZoomConversion){
			const zoom = window.EXPERIMENTAL_SETTINGS?.gridZoomConversion; 
			change_zoom(zoom / parseFloat(window.CURRENT_SCENE_DATA.hpps));
		}
	})


	let zoom_center = $("<div id='zoom_fit' class='ddbc-tab-options--layout-pill hasTooltip button-icon hideable' data-name='fit screen (0)'><div class='ddbc-tab-options__header-heading'><span class='material-icons button-icon'>fit_screen</span></div></div>");
	zoom_center.click(reset_zoom);
	zoom_section.append(zoom_center);

	let zoom_minus = $("<div id='zoom_minus' class='ddbc-tab-options--layout-pill'><div class='ddbc-tab-options__header-heading hasTooltip button-icon hideable' data-name='zoom out (-)'><span class='material-icons button-icon'>zoom_out</span></div></div>");

	zoom_minus.click(function() { throttledZoom(0.90, 0)});
	zoom_section.append(zoom_minus);

	let zoom_plus = $("<div id='zoom_plus' class='ddbc-tab-options--layout-pill'><div class='ddbc-tab-options__header-heading hasTooltip button-icon hideable' data-name='zoom in (+)'><span class='material-icons button-icon'>zoom_in</span></div></div>");
	zoom_plus.click(function() { throttledZoom(1.10, 0)});
	zoom_section.append(zoom_plus);

	let hide_interface = $(`<div id='hide_interface_button' class='ddbc-tab-options--layout-pill'><div class='ddbc-tab-options__header-heading hasTooltip button-icon' data-name='Unhide interface (shift+h)'><span class='material-icons md-16 button-icon'>visibility</span></div></div>`);
	hide_interface.css({
		display: "none",
		position: "absolute",
		opacity: 0.1,
		right: '0px',
		top: "-30px"
	});
	zoom_section.append(hide_interface);

	$(".avtt-sidebar-controls").append(zoom_section);
	const zoomOffset = (window.DM || is_spectator_page()) ? 31 : 80;
	zoom_section.css("right", (get_sidebar_width() + zoomOffset) + "px");
	zoom_section.data("zoom-offset", zoomOffset);
}

function checkForExportRemind() {
	if(!window.DM) return;
	function daysPassedSinceExport(campaignId) {
		const storageKey = `AVTT-exportStamp-${campaignId || window.CAMPAIGN_INFO.id}`;	
		const lastSaved = localStorage.getItem(storageKey);
		return lastSaved ? (Date.now() - parseInt(lastSaved, 10)) / 86400000 : NaN;
	}

	function showExportReminder() {
		let exportReminder = $(`#exportReminder`);
		if(exportReminder.length > 0) {
			exportReminder.show();
			return;
		}
		exportReminder = find_or_create_generic_draggable_window("exportReminder", "Export Reminder", false, false, '#exportReminder', 'fit-content', '10%', '10%', '10%', false, '', false, true);	
		exportReminder.append(
			$(`<div style="background: var(--background-color, #fff);
								padding: 20px;
								display: flex;
								flex-direction: column;
								gap: 5px;
								font-size: 16px;
								font-weight: bold;
								top: -2px;
								position: relative;
								border-radius: 0px 0px 5px 5px;
							">
			<span>It is time to do an export of this campaign.</span>
			<button id="exportRemindButton">Export</button>
			</div>`)
		);
		$('#exportRemindButton').click(function (e) {
			e.stopPropagation();
			export_file('', true);
			$(`#exportReminder .title_bar_close_button`).click();
		});
	}
	const remindSetting = get_avtt_setting_value('exportRemind');
	const days = daysPassedSinceExport();
	if(remindSetting != 0 && (isNaN(days) || days > parseInt(remindSetting))) {
		showExportReminder();
	}
}


/**
 * Show loading screen.
 *
 * The first time the screen loads, we cover it with an overlay to mask all the UI changes we do.
 * This builds and injects a nice loading indicator to inform the user that everything is fine.
 * See `Load.js` for the injection of the overlay.
 */
function init_loading_overlay_beholder() {

	if ($("#loading-overlay-beholder").length > 0) return;

	let loadingText = "One Moment While We Set The Scene...";
	if (is_characters_page()) {
		loadingText = "We'll Set The Scene When The DM Is Ready.";
	}
	let loadingIndicator = $(`
		<div id="loading-overlay-beholder">
			<div class="sidebar-panel-loading-indicator" style="padding:0px;border-radius:40px;">
				<svg class="beholder-dm-screen loading-status-indicator__svg animate" viewBox="0 0 285 176" fill="none" xmlns="http://www.w3.org/2000/svg" style="overflow:visible;margin-top:100px;width:100%;position:relative;padding:0 10%;"><defs><path id="beholder-eye-move-path" d="M0 0 a 15 5 0 0 0 15 0 a 15 5 0 0 1 -15 0 z"></path><clipPath id="beholder-eye-socket-clip-path"><path id="eye-socket" fill-rule="evenodd" clip-rule="evenodd" d="M145.5 76c-8.562 0-15.5-7.027-15.5-15.694 0-8.663 6.938-1.575 15.5-1.575 8.562 0 15.5-7.088 15.5 1.575C161 68.973 154.062 76 145.5 76z"></path></clipPath></defs><g class="beholder-dm-screen__beholder"><path fill-rule="evenodd" clip-rule="evenodd" d="M145.313 77.36c-10.2 0-18.466-8.27-18.466-18.47 0-10.197 8.266-1.855 18.466-1.855 10.199 0 18.465-8.342 18.465 1.855 0 10.2-8.266 18.47-18.465 18.47m59.557 4.296l-.083-.057c-.704-.5-1.367-1.03-1.965-1.59a12.643 12.643 0 0 1-1.57-1.801c-.909-1.268-1.51-2.653-1.859-4.175-.355-1.521-.461-3.179-.442-4.977.007-.897.049-1.835.087-2.827.038-.995.079-2.032.053-3.194-.031-1.158-.11-2.445-.519-3.97a10.494 10.494 0 0 0-1.014-2.43 8.978 8.978 0 0 0-1.938-2.32 9.64 9.64 0 0 0-2.468-1.54l-.314-.137-.299-.114-.609-.212c-.382-.105-.787-.227-1.151-.298-1.495-.315-2.819-.383-4.065-.39-1.248-.004-2.407.087-3.534.2a56.971 56.971 0 0 0-3.18.44c-6.271.646-12.648 1.559-13.689-.837-1.079-2.487-3.35-8.058 3.115-12.19 4.076.154 8.141.347 12.179.62 1.461.098 2.914.212 4.36.34-4.614.924-9.314 1.7-14.019 2.43h-.015a2.845 2.845 0 0 0-2.388 3.066 2.84 2.84 0 0 0 3.088 2.574c5.125-.462 10.25-.973 15.416-1.696 2.592-.378 5.17-.776 7.88-1.42a29.7 29.7 0 0 0 2.108-.59c.181-.06.363-.117.56-.193.197-.072.378-.136.594-.227.208-.09.405-.17.643-.291l.345-.174.394-.235c.064-.042.124-.076.196-.125l.235-.174.235-.174.117-.099.148-.136c.098-.094.189-.189.283-.287l.137-.152a3.44 3.44 0 0 0 .166-.22c.114-.154.224-.317.318-.484l.072-.125.038-.064.042-.09a5.06 5.06 0 0 0 .367-1.154c.045-.308.06-.63.045-.944a4.322 4.322 0 0 0-.042-.458 5.19 5.19 0 0 0-.386-1.207 5.356 5.356 0 0 0-.499-.799l-.091-.117-.072-.083a5.828 5.828 0 0 0-.303-.318l-.155-.151-.083-.076-.057-.05a9.998 9.998 0 0 0-.503-.382c-.152-.102-.28-.178-.424-.265l-.205-.124-.181-.091-.36-.186a18.713 18.713 0 0 0-.643-.28l-.591-.23c-1.521-.538-2.853-.856-4.197-1.159a83.606 83.606 0 0 0-3.951-.772c-2.604-.45-5.185-.829-7.763-1.166-4.273-.564-8.531-1.029-12.785-1.46 0-.004-.004-.004-.004-.004a38.55 38.55 0 0 0-4.81-3.1v-.004c.397-.223.965-.424 1.688-.549 1.135-.208 2.551-.242 4.05-.185 3.024.11 6.366.59 10.022.662 1.832.02 3.781-.056 5.84-.56a12.415 12.415 0 0 0 3.081-1.188 10.429 10.429 0 0 0 2.702-2.135 2.841 2.841 0 0 0-3.774-4.205l-.208.152c-.825.594-1.76.87-2.956.942-1.188.068-2.566-.09-4.004-.367-2.907-.553-6.003-1.556-9.5-2.32-1.763-.371-3.644-.7-5.802-.73a16.984 16.984 0 0 0-3.455.298 13.236 13.236 0 0 0-3.774 1.333 13.065 13.065 0 0 0-3.376 2.615 14.67 14.67 0 0 0-1.646 2.154h-.004a41.49 41.49 0 0 0-8.436-.863c-1.518 0-3.017.079-4.489.238-1.79-1.563-3.444-3.198-4.833-4.913a21.527 21.527 0 0 1-1.4-1.903 15.588 15.588 0 0 1-1.094-1.893c-.606-1.241-.905-2.422-.893-3.22a3.38 3.38 0 0 1 .038-.55c.034-.155.06-.31.121-.446.106-.273.276-.534.571-.776.579-.496 1.681-.81 2.884-.689 1.207.114 2.487.629 3.615 1.476 1.135.848 2.111 2.044 2.868 3.444l.038.076a2.848 2.848 0 0 0 3.471 1.329 2.843 2.843 0 0 0 1.714-3.641c-.768-2.135-1.96-4.235-3.675-6.003-1.71-1.76-3.924-3.18-6.502-3.872a12.604 12.604 0 0 0-4.076-.416 11.248 11.248 0 0 0-4.284 1.128 10.405 10.405 0 0 0-3.702 3.054c-.499.655-.901 1.37-1.237 2.104-.318.73-.568 1.488-.731 2.237-.337 1.503-.356 2.96-.238 4.315.125 1.362.405 2.63.764 3.822.36 1.196.803 2.317 1.298 3.373a31.9 31.9 0 0 0 1.605 3.043c.458.768.935 1.506 1.427 2.233h-.004a39.13 39.13 0 0 0-4.515 2.384c-3.111-.344-6.2-.76-9.242-1.294-2.033-.364-4.043-.769-6.007-1.26-1.96-.485-3.876-1.045-5.662-1.726a24.74 24.74 0 0 1-2.528-1.102c-.772-.393-1.48-.829-1.987-1.234a4.916 4.916 0 0 1-.56-.507c-.02-.015-.03-.03-.046-.045.288-.28.761-.621 1.314-.905.719-.382 1.566-.711 2.456-.984 1.79-.556 3.762-.9 5.76-1.098l.046-.007a2.843 2.843 0 0 0 2.547-2.805 2.846 2.846 0 0 0-2.824-2.868c-2.301-.02-4.628.11-7.028.567-1.2.231-2.418.538-3.671 1.022-.628.246-1.26.526-1.911.901a10.12 10.12 0 0 0-1.96 1.446c-.648.62-1.307 1.438-1.757 2.524-.114.261-.197.56-.284.844a7.996 7.996 0 0 0-.166.909c-.061.609-.05 1.237.049 1.809.189 1.162.632 2.12 1.109 2.891a11.265 11.265 0 0 0 1.529 1.942c1.056 1.082 2.127 1.88 3.194 2.6a33.287 33.287 0 0 0 3.21 1.855c2.142 1.093 4.284 1.979 6.434 2.774a98.121 98.121 0 0 0 6.464 2.112c.511.147 1.018.291 1.529.435a36.8 36.8 0 0 0-4.458 7.089v.004c-1.908-2.014-3.876-3.997-6.022-5.931a52.386 52.386 0 0 0-3.471-2.888 31.347 31.347 0 0 0-2.028-1.408 17.575 17.575 0 0 0-2.574-1.378 11.177 11.177 0 0 0-1.888-.616c-.761-.16-1.73-.31-3.02-.107a6.543 6.543 0 0 0-1.007.254 6.508 6.508 0 0 0-2.79 1.84 6.7 6.7 0 0 0-.594.783c-.083.129-.174.269-.238.39a7.248 7.248 0 0 0-.681 1.692 9.383 9.383 0 0 0-.3 2.02c-.022.584 0 1.09.038 1.568.084.953.231 1.786.401 2.577l.39 1.764c.027.14.065.268.087.408l.057.428.121.855.065.428.033.443.072.886c.061.586.061 1.196.076 1.801.05 2.426-.11 4.92-.435 7.407a50.6 50.6 0 0 1-1.503 7.35c-.17.594-.367 1.17-.548 1.76a55.283 55.283 0 0 1-.632 1.684l-.352.791c-.061.129-.114.276-.178.39l-.193.356-.186.355c-.064.121-.129.246-.193.326-.129.185-.257.375-.378.575l-.303.485a2.813 2.813 0 0 0 4.462 3.387c.295-.322.59-.655.878-.988.155-.17.265-.333.382-.496l.349-.488.344-.492c.117-.166.2-.325.303-.492l.583-.98a53.92 53.92 0 0 0 1.018-1.964c.295-.659.61-1.321.89-1.984a58.231 58.231 0 0 0 2.69-8.114 58.405 58.405 0 0 0 1.51-8.493c.068-.73.152-1.454.167-2.203l.045-1.12.02-.56-.012-.568-.004-.205c.167.186.333.371.496.557 1.608 1.84 3.179 3.838 4.708 5.889a181.94 181.94 0 0 1 4.481 6.328c.14.2.311.428.477.617.284.33.594.62.924.874 0 .216.003.424.015.636-2.661 2.861-5.265 5.821-7.748 9.034-1.567 2.06-3.096 4.19-4.485 6.715-.685 1.267-1.347 2.645-1.854 4.363-.246.879-.454 1.851-.496 3.02l-.007.44.022.473c.012.159.02.314.038.477.023.166.05.337.076.503.113.666.333 1.385.65 2.07.16.337.356.67.557.992.212.299.44.613.681.878a8.075 8.075 0 0 0 1.54 1.328c1.05.697 2.04 1.06 2.938 1.31 1.79.466 3.292.519 4.723.507 2.842-.053 5.367-.48 7.853-.98 4.943-1.022 9.618-2.434 14.243-3.948a2.845 2.845 0 0 0 1.911-3.236 2.842 2.842 0 0 0-3.323-2.267h-.015c-4.648.878-9.322 1.635-13.864 1.965-2.252.155-4.511.208-6.46-.027a10.954 10.954 0 0 1-1.685-.322c.004-.015.012-.026.015-.037.133-.273.322-.606.534-.954.235-.36.477-.73.768-1.117 1.14-1.548 2.619-3.164 4.183-4.723a83.551 83.551 0 0 1 2.585-2.468 35.897 35.897 0 0 0 2.312 4.16c.125.2.261.405.397.602 3.747-.413 7.415-1.06 10.356-1.617l.037-.007a7.47 7.47 0 0 1 8.702 5.957 7.491 7.491 0 0 1-4.724 8.38C132.172 94.372 138.542 96 145.313 96c20.358 0 37.087-14.708 38.994-33.514.193-.05.386-.098.576-.144a23.261 23.261 0 0 1 2.354-.458c.726-.102 1.393-.14 1.847-.125.125-.004.193.015.299.012.03.003.064.007.098.007h.053c.008.004.015.004.027.004.106 0 .094-.019.09-.068-.007-.05-.022-.125.019-.117.038.007.125.083.216.26.087.19.186.443.269.761.079.33.159.69.219 1.102.129.806.216 1.745.307 2.725.091.984.178 2.02.306 3.1.262 2.138.682 4.435 1.533 6.683.837 2.245 2.154 4.406 3.812 6.15.825.871 1.725 1.655 2.66 2.336.943.677 1.919 1.26 2.911 1.782a2.848 2.848 0 0 0 3.641-.874 2.848 2.848 0 0 0-.674-3.966" fill="#0398F3"></path><g clip-path="url(#beholder-eye-socket-clip-path)"><circle cx="137.5" cy="60" r="7" fill="#1B9AF0"><animateMotion dur="2.3s" repeatCount="indefinite"><mpath xlink:href="#beholder-eye-move-path"></mpath></animateMotion></circle></g></g><g class="beholder-dm-screen__screen"><path fill="#EAEEF0" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" d="M76 76h136v97H76z"></path><path d="M218 170.926V74.282l64-35.208v96.644l-64 35.208zM70 171.026V74.318L3 38.974v96.708l67 35.344z" fill="#F3F6F9" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"></path></g></svg>
				<div class="loading-status-indicator__subtext">${loadingText}</div>
			</div>
		</div>
	`);
	loadingIndicator.css({
		"position": "fixed",
		"width": "400px",
		"height": "400px",
		"margin": "auto",
		"top": "0px",
		"bottom": "0px",
		"left": "0px",
		"right": "0px"
	});
	$("#loading_overlay").append(loadingIndicator);
}

/**
 * Initializes the help menu.
 */
function init_help_menu() {
	const linkSvg = `<svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 0 24 24" width="18px" fill="#000000"><path d="M0 0h24v24H0V0z" fill="none"></path><path d="M18 19H6c-.55 0-1-.45-1-1V6c0-.55.45-1 1-1h5c.55 0 1-.45 1-1s-.45-1-1-1H5c-1.11 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6c0-.55-.45-1-1-1s-1 .45-1 1v5c0 .55-.45 1-1 1zM14 4c0 .55.45 1 1 1h2.59l-9.13 9.13c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0L19 6.41V9c0 .55.45 1 1 1s1-.45 1-1V4c0-.55-.45-1-1-1h-5c-.55 0-1 .45-1 1z"></path></svg>`
	$('body').append(`
		<div id="help-container">
			<div id="help-menu-outside"></div>
			<div id="help-menu">
				<div class="help-tabs">
					<ul>
						<li class="active"><a href="#tab1">Keyboard/Mouse shortcuts</a></li>
						<li><a href="#" class='popout' data-href="https://github.com/cyruzzo/AboveVTT/wiki" data-name='AboveVTT Wiki'>Wiki ${linkSvg}</a></li>
						<li><a href="#" class="popout" data-href="https://www.youtube.com/watch?v=AaSClv4jSbk&list=PLW0tvNe3gIM00xQCReTWi8CPrXBJyDQmG" data-name="AboveVTT Tutorial Playlist">Video Tutorial Playlist ${linkSvg}</a></li>
						<li><a href="#tab2">FAQ</a></li>
						<li><a href="#tab3">Scene Creation</a></li>
						<li><a href="#tab4">Player UI</a></li>
						<li><a href="#tab5">Fog, Light and Vision</a></li>
						<li><a href="#tab6">Sound</a></li>
						<li><a href="#tab7">Settings</a></li>
						<li><a href="#tab8">Tokens and Combat</a></li>
						<li><a href="#tab9">Map Manipulation</a></li>
						<li><a href="#tab10">Quick Start</a></li>
						<li><a href="#tab11">In-person tools</a></li>
						<li><a href="#tab12">Performance Suggestions</a></li>
						<li><a href="#tab13">Discord Integration</a></li>
						<!-- some unused numbers here for more tabs -->
						<li><a href="#tab21">Get Help</a></li>		
						<li><a href="#tab22">Compatible Tools</a></li>
					</ul>
				</div>

				<section class="tabs-content">
					<div id="tab1">
						<h3>Keyboard/Mouse Shortcuts</h3>
						<dl>
							<dt>SPACE</dt>
							<dd>Show/hide character sheet (players only)</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+SPACE</dt>
							<dd>Center Player Token (players only)</dd>
						</dl>
						<dl>
							<dt>${getCtrlKeyName()}+SPACE</dt>
							<dd>Center Current Turn Token</dd>
						</dl>
						<dl>
							<dt>Q</dt>
							<dd>Show/hide sidebar</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+G</dt>
							<dd>Show/hide high visibility grid</dd>
						</dl>
						<dl>
							<dt>ESC</dt>
							<dd>Cancel button selections</dd>
						</dl>
						<dl>
							<dt>S</dt>
							<dd>Select tool</dd>
						</dl>
						<dl>
							<dt>R</dt>
							<dd>Ruler</dd>
						</dl>
						<dl>
							<dt>F</dt>
							<dd>Fog menu</dd>
						</dl>
						<dl>
							<dt>W</dt>
							<dd>Wall tool</dd>
						</dl>
						<dl>
							<dt>D</dt>
							<dd>Draw tool</dd>
						</dl>
						<dl>
							<dt>T</dt>
							<dd>Text tool</dd>
						</dl>
						<dl>
							<dt>A</dt>
							<dd>Area of effect menu</dd>
						</dl>
						<dl>
							<dt>C</dt>
							<dd>Combat tracker</dd>
						</dl>
						<dl>
							<dt>N</dt>
							<dd>Next creature in combat</dd>
						</dl>
						<dl>
							<dt>P</dt>
							<dd>Prev creature in combat</dd>
						</dl>
						<dl>
							<dt>Drag select box up</dt>
							<dd>Select tokens fully in the select box.</dd>
						</dl>
						<dl>
							<dt>Drag select box down</dt>
							<dd>Select tokens partially in the select box.</dd>
						</dl>
						<dl>
							<dt>Drag eye icon to rotate (above token)</dt>
							<dd>Rotate selected tokens to face the eye. Hold ${getShiftKeyName()} to snap to half grid increments.</dd>
						</dl>
						<dl>
							<dt>Drag aoe origin icon (top right of token)</dt>
							<dd>Rotate selected AoE around it\'s origin point. Hold ${getShiftKeyName()} to snap to half grid increments.</dd>
						</dl>
						<dl>
							<dt>Drag center point icon to rotate (top right of token)</dt>
							<dd>Rotate selected tokens as a group around the center point. Hold ${getShiftKeyName()} to snap to half grid increments.</dd>
						</dl>
						<dl>
							<dt>Double Click on Scene/Token</dt>
							<dd>Ping/highlight location or token to all players. The DM has a quick toggle (right side) for centering player views on scene ping.</dd>
						</dl>
						<dl>
							<dt>-</dt> <dt>${getCtrlKeyName()}+Mouse Wheel Down</dt>
							<dd>Zoom out</dd>
						</dl>
						<dl>
							<dt>=</dt> <dt>+</dt> <dt>${getCtrlKeyName()}+Mouse Wheel Up</dt>
							<dd>Zoom in</dd>
						</dl>
						<dl>
							<dt>Arrow Keys</dt> 
							<dd>Move selected tokens in direction of arrow key</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+Arrow Keys</dt> 
							<dd>Rotate selected tokens to face in direction of arrow key</dd>
						</dl>
						<dl>
							<dt>[</dt>&nbsp;<dt>]</dt>&nbsp;<dt>${getShiftKeyName()}+[</dt>&nbsp;<dt>${getShiftKeyName()}+]</dt> 
							<dd>Rotate selected tokens as a group. Shift rotates in smaller increments</dd>
						</dl>
						<dl>
							<dt>|</dt> <dt>${getShiftKeyName()}+\\</dt>
							<dd>Flip selected tokens images</dd>
						</dl>
						<dl>
							<dt>'</dt><dd>Move selected tokens to top of stack</dd>
						</dl>
						<dl>
							<dt>/</dt><dd>Move selected tokens to bottom of stack</dd>
						</dl>
						<dl>
							<dt>1-9</dt>
							<dd>Add Custom Numkey Dice to Dice Pool</dd>
						</dl>
							<dt>${getModKeyName()}+1-9</dt>
							<dd>Remove Custom Numkey Dice from Dice Pool</dd>
						</dl>
						<dl>
							<dt>- (with Dice Pool or Mod adjuster visibile)</dt>
							<dd>Subtract from Roll Mod</dd>
						</dl>
						<dl>
							<dt>=</dt> / <dt>+</dt> (with Dice Pool or Mod adjuster visibile)</dt>
							<dd>Add to Roll Mod</dd>
						</dl>
						<dl>
							<dt>Enter</dt>
							<dd>Roll added dice pool</dd>
						</dl>
						<dl>
							<dt>F1 through F4</dt>
							<dd>Load saved location and zoom</dd>
						</dl>
						<dl>
							<dt>Shift+F1 through Shift+F4</dt>
							<dd>Save current location and zoom</dd>
						</dl>
						<dl>
							<dt>${getModKeyName()} (held)</dt>
							<dd>Temporarily toggle grid snapping</dd>
						</dl>
						<dl>
							<dt>${getAltKeyName()} (held)</dt>
							<dd>Temporarily activate ruler</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+H</dt>
							<dd>Hide buttons from screen (spectator mode)</dd>
						</dl>
						<dl>
							<dt>${getModKeyName()}+C</dt>
							<dd>Copy Selected Token/Walls</dd>
						</dl>
						<dl>
							<dt>${getModKeyName()}+V</dt>
							<dd>Paste Selected Tokens/Walls</dd>
						</dl>
						<dl>
						<dt>${getModKeyName()}+${getShiftKeyName()}+V</dt>
							<dd>Paste clipboard text as token note on scene</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+L</dt>
							<dd>Enable/Disable locked token interation (DM only)</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+V</dt>
							<dd>Temporary check token vision.</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+W</dt>
							<dd>Toggle always show walls. Will also show 'hidden icon' doors/windows.</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+P</dt>
							<dd>Open portal config window.</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+E</dt>
							<dd>Toggle always show elevation. Will always show elevation areas.</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+S</dt>
							<dd>Toggle snap drawings to grid. This includes drawings from most menus - fog, draw, light, walls etc.</dd>
						</dl>
						<dl>
							<dt>Hold ${getModKeyName()} while using most tools</dt>
							<dd>Temporary toggle snap tools to grid on/off (opposite of the toggle set). This includes drawings from most menus - fog, draw, light, walls etc.</dd>
						</dl>
						<dl>
							<dt>B</dt>
							<dd>Open selected token statblock</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+B</dt>
							<dd>Popout selected token(s) statblocks. (Only works for statblocks that allow popout)</dd>
						</dl>
						<dl>
							<dt>I</dt>
							<dd>View selected token images/video</dd>
						</dl>
						<dl>
							<dt>H</dt>
							<dd>Hide/unhide selected tokens.</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+Click Token</dt>
							<dd>Select multiple tokens</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+Drag Token</dt>
							<dd>If token is grouped or multiple tokens selected just move the one token</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+Click Door/Window</dt>
							<dd>Quick toggle door/window locked</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+Click Portal</dt>
							<dd>Force recenter camera and instant teleport token for those receiving the message. (Always does this for those clicking the portal)</dd>
						</dl>
						<dl>
							<dt>${getModKeyName()}+A with Select tool</dt>
							<dd>Selects all tokens</dd>
						</dl>
						<dl>
							<dt>${getModKeyName()}+D</dt>
							<dd>Select all dead tokens. (Any token with 0 hp and max hp > 0)</dd>
						</dl>
						<dl>
							<dt>${getModKeyName()}+A with Walls tool : edit points</dt>
							<dd>Selects all wall points</dd>
						</dl>
						<dl>
							<dt>Hold ${getShiftKeyName()} while selecting wall points with edit point tool</dt>
							<dd>Adds any selected points to already selected group of points.</dd>
						</dl>
						<dl>
							<dt>Hold ${getShiftKeyName()} while editting wall points</dt>
							<dd>Instead of moving all selected points, it will rescale all lines that have a point selected.</dd>
						</dl>
						<dl>
							<dt>Hold ${getShiftKeyName()} while adding token(s) to map</dt>
							<dd>Token(s) are added in hidden state</dd>
						</dl>

						<dl>
							<dt>${getModKeyName()}+click scenes/folders/tokens while reordering (DM only)</dt>
							<dd>This adds/removes scenes and folders to the selection group in the scene listing, and tokens in the token listing.</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}+click scenes/folders while reordering (DM only)</dt>
							<dd>In the scenes listing, this adds the rows between the clicked item and another selected item in the same folder to the selection group.</dd>
						</dl>
						<dl>
							<dt>UP/DOWN arrows</dt>
							<dd>Will cycle through fog & draw options if menu open</dd>
						</dl>
						<dl>
							<dt>${getShiftKeyName()}/${getModKeyName()} Click on Icon Rolls and Most Character/Extras/Monsters d20 Rolls</dt>
							<dd>Will roll with ADV/DIS respectively</dd>
						</dl>
						<dl>
							<dt>${getAltKeyName()} + ${getShiftKeyName()}/${getModKeyName()} Click on Icon Rolls and Most Character/Extras/Monsters d20 Rolls</dt>
							<dd>Will roll with Super ADV/DIS respectively</dd>
						</dl>
		
					</div>

					<div id="tab2" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true">
						<iframe src=''></iframe>
					</div>
					<div id="tab3" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.g7app6ltg7nq"></div>
					<div id="tab4" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.514yompiqqkv"></div>
					<div id="tab5" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.5s8va6pc895f"></div>
					<div id="tab6" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.j0fwkrx8203i"></div>
					<div id="tab7" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#kix.bqz5eec7dr2a"></div>
					<div id="tab8" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.vcs37mnw8lej"></div>
					<div id="tab9" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.l17lakiwxlm6"></div>
					<div id="tab10" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.it30rzhxilz3"></div>
					<div id="tab11" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.6jh5zmtqvn3f"></div>
					<div id="tab12" class='googledoc bookmark' data-src="https://docs.google.com/document/d/e/2PACX-1vRSJ6Izvldq5c9z_d-9-Maa8ng1SUK2mGSQWkPjtJip0cy9dxAwAug58AmT9zRtJmiUx5Vhkp7hATSt/pub?embedded=true#h.mob2z6z5azn2"></div>
					<!-- Youtube iframe does not currently show playlist data, changed this to a external link
					<div id="tab20">
						<iframe width="560" height="315" src="https://www.youtube-nocookie.com/embed/videoseries?list=PLW0tvNe3gIM00xQCReTWi8CPrXBJyDQmG&rel=0" title="YouTube video player" frameborder="0" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" allowfullscreen></iframe>
					</div> 
					-->
					<div id="tab13" style="padding: 10px 15px; line-height: 1.6;">
						<h3>Discord Webhook Integration</h3>
						<p>AboveVTT can automatically relay dice rolls, character actions, and tabletop chat to your Discord server using standard incoming webhooks.</p>

						<h4>Channel Routing</h4>
						<ul>
							<li><strong>Player Log (#player-log):</strong> Receives public player rolls, public DM rolls, and in-character chat. Secret DM rolls and private whispers are <em>never</em> sent here.</li>
							<li><strong>DM Log (#dm-log):</strong> A private channel for the DM. Receives secret rolls ("To Self" / "To DM"), private whispers (<code>/w</code>), and optional mirrored public rolls for a complete session ledger.</li>
							<li><strong>Send To Everyone:</strong> If you roll a secret roll as the DM, clicking <em>"Send To Everyone"</em> in the game log will broadcast it to <code>#player-log</code> with a <code>📢 [Revealed]</code> tag!</li>
						</ul>

						<h4>How to Create Webhooks in Discord (3 Steps)</h4>
						<ol>
							<li>In your Discord server, hover over your channel (e.g. <code>#player-log</code>) and click the <strong>Gear icon (Edit Channel)</strong>.</li>
							<li>Click <strong>Integrations</strong> on the left, then click <strong>Webhooks</strong> &rarr; <strong>New Webhook</strong>.</li>
							<li>Give it a name (e.g. <em>AboveVTT Game Log</em>), click <strong>Copy Webhook URL</strong>, and paste it into AboveVTT settings under <strong>Discord Integration &rarr; Edit</strong>. Repeat for <code>#dm-log</code>!</li>
						</ol>
						<p>For more details, see the official <a href="https://support.discord.com/hc/en-us/articles/228383668-Intro-to-Webhooks" target="_blank" style="text-decoration: underline; color: -webkit-link;">Discord Intro to Webhooks Guide</a>.</p>

						<h4>Campaign vs Global Settings</h4>
						<p>By default, <strong>Use Across All Campaigns</strong> is set to <em>Global</em>, allowing all your campaigns to share the same Discord webhook configuration. If you run multiple campaigns with distinct Discord servers or channels, switch this toggle to <strong>This Campaign</strong> to store independent webhook settings for each campaign.</p>
					</div>
					<div id="tab21">
						AboveVTT is an open source project. The developers build it in their free time, and rely on users to report and troubleshoot bugs. If you're experiencing a bug, here are a few options: 
						<ul id="help-error-container">
							<li><a href="https://github.com/cyruzzo/AboveVTT/issues?q=is%3Aissue+label%3Abug" target="_blank" style="text-decoration:underline;color:-webkit-link;">Check Github</a> (Use the search/filter bar at the top of the screen)</li>
							<li><a href="https://discord.gg/cMkYKqGzRh" target="_blank" style="text-decoration:underline;color:-webkit-link;">Join the Discord</a> The Discord community is very active. Search for your issue, and if you don't find anything, ask in the #support room.</li>
							<li><a href="https://www.reddit.com/r/AboveVTT/" target="_blank" style="text-decoration:underline;color:-webkit-link;">Check the subreddit</a> The Subreddit is less active, but there's a lot of good info there.</li>
						</ul>
						<button id="help-error-container-copy-logs-button">Copy logs to clipboard</button><span class="material-symbols-outlined" style="color:red;font-size: 40px;top: 16px;position: relative;">line_start_arrow_notch</span>Use this button to share logs with developers!
					</div>
					<div id="tab22">
						<div class='help-compatible-tool'>
							<a href='https://dddice.com' target="_blank">
								<img class='compatible-tool-icon dddice-icon' src='https://abovevtt-assets.s3.eu-central-1.amazonaws.com/compatible-tools/logo-light-fs8.png'/>
								<span class='compatible-tool-title'>dddice</span>
							</a>
							<span class='compatible-tool-desc'>A multiplayer dice roller that allows you to roll, create, and collect 3D dice with your party or community.</span>
						</div>
						<div class='help-compatible-tool'>
							<a href='https://www.dungeonalchemist.com/' target="_blank">
								<img class='compatible-tool-icon da-icon' src='https://abovevtt-assets.s3.eu-central-1.amazonaws.com/compatible-tools/DungeonAlchemist-Logo-Softshadow-0907.png'/>
								<span class='compatible-tool-title'>Dungeon Alchemist</span>
							</a>
							<span class='compatible-tool-desc'>An AI-powered map-making application that enables you to make high-quality content fast! Export maps as a UVTT file to import maps, light and walls into AboveVTT.</span>
						</div>
						<div class='help-compatible-tool'>
							<a href='https://maps.wrpgmaps.com/' target="_blank">
								<img class='compatible-tool-icon wrpg-icon' src='https://cdn.shopify.com/s/files/1/0823/8691/1561/files/Black_counture2_x320.png?v=1762448203'/>
								<span class='compatible-tool-title'>WRPG Maps</span>
							</a>
							<span class='compatible-tool-desc'>WRPG Maps keeps your battle maps ready for your virtual tabletop.
								<br><br>• Upload a map picture, or a Universal VTT file (.dd2vtt, .uvtt, .df2vtt) with its walls.
								<br>• Draw walls, doors, windows and lights in the free editor. With a WRPG membership, the walling assistant can draw them for you.
								<br>• Download an importable '.abovevtt' file for scenes hosted on WRPG MAPS, or as Universal VTT files.
							</span>
						</div>
					</div>

				</section>
			</div>
		</div>
	`);

	$('#help-container').fadeOut(0);


	$('.help-tabs a').on('click', function() {

		if($(this).hasClass('popout')){
			window.open($(this).attr('data-href'), $(this).attr('data-name'), 'width=800,height=600');
			return;
		}
		$('.help-tabs li').removeClass('active');
		$(this).parent().addClass('active');
		let currentTab = $(this).attr('href');
		$('.tabs-content>div').hide();
		if($(currentTab).hasClass('bookmark')){
			$('.tabs-content>div#tab2').show();
			let src = $(currentTab).attr('data-src');
			$('.tabs-content>div#tab2').find('iframe').remove();
			$('.tabs-content>div#tab2').append(`<iframe src='${window.EXTENSION_PATH}iframe.html?src=${encodeURIComponent(src).replace(/'/g, '%27')}'
						allowfullscreen
						webkitallowfullscreen
						mozallowfullscreen></iframe>`)
		}

		$(currentTab).show();
		return false;
	});

	$('#help-menu-outside').on('click', function() {
		$('#help-container').fadeOut(200);
		delete window.logSnapshot;
	});

	$("#help_button").click(function(e) {
		// if a user is opening the help menu to grab logs, we want to capture logs as close to the event as possible.
		window.logSnapshot = process_monitored_logs();
		$('#help-container').fadeIn(200);
	});

	$("#help-error-container-copy-logs-button").on('click', function() {
		copy_to_clipboard(window.logSnapshot);
	});
}


/**
 * Gathers browser information from User Agent.
 * @returns Object
 */
function get_browser() {
	let ua=navigator.userAgent,tem,M=ua.match(/(opera|chrome|safari|firefox|msie|trident(?=\/))\/?\s*(\d+)/i) || [];
	if(/trident/i.test(M[1])){
			tem=/\brv[ :]+(\d+)/g.exec(ua) || [];
			return {name:'IE',version:(tem[1]||'')};
			}
	if(M[1]==='Chrome'){
			tem=ua.match(/\bOPR|Edge\/(\d+)/)
			if(tem!=null)   {return {name:'Opera', version:tem[1]};}
			}
	M=M[2]? [M[1], M[2]]: [navigator.appName, navigator.appVersion, '-?'];
	if((tem=ua.match(/version\/(\d+)/i))!=null) {M.splice(1,1,tem[1]);}
	return {
		name: M[0],
		version: M[1],
		mozilla: M[0] == "Firefox",
		chrome: M[0] == "Chrome",
		msie: M[0] == "Internet Explorer",
		opera: M[0] == "Opera",
		safari: M[0] == "Safari"
	};
}

/**
 * When playing on the characters page, this will show/hide the character sheet.
 * When not on the character page, `open_player_sheet` and `close_player_sheet` are used.
 */
function toggle_player_sheet() {
	if (is_player_sheet_open()) {
		hide_player_sheet();
	} else {
		show_player_sheet();
	}
}

/**
 * When playing on the characters page, this will tell you if the character sheet is open.
 * When not on the character page, `open_player_sheet` and `close_player_sheet` are used.
 */
function is_player_sheet_open() {
	return $(".ct-character-sheet__inner").css("z-index") > 0;
}

/**
 * When playing on the characters page, this will show the character sheet.
 * When not on the character page, `open_player_sheet` is used.
 */
function show_player_sheet() {

	$(".ct-character-sheet__inner, [class*='styles_mobileNav']>div>button[class*='styles_navToggle']").css({
		"display": "",
		"z-index": 21000
	});
	$("[class*='styles_mobileNav']").toggleClass('visibleMobileNav', true);
	$(".site-bar").css({
		"display": "",
		"z-index": 21000
	});
	if (window.innerWidth > 1540) { // DDB resize point + sidebar width
		// the reactive nature of the character sheet starts messing with our thin layout so don't allow the thin layout on smaller screens. Let DDB do their condensed/tablet/mobile view instead
		$("#sheet_resize_button").show();
	} else {
		$("#sheet_resize_button").hide();
	}
	$('#sheet_button').find(".ddbc-tab-options__header-heading").addClass("ddbc-tab-options__header-heading--is-active");
	if (window.innerWidth < 1024) {
		window.reopenPanel = is_sidebar_visible();
		hide_sidebar();
	}
}

/**
 * When playing on the characters page, this will hide the character sheet.
 * When not on the characters page, `close_player_sheet` is used.
 */
function hide_player_sheet() {

	$(".ct-character-sheet__inner, [class*='styles_mobileNav']>div>button[class*='styles_navToggle']").css({
		"display": "none",
		"z-index": -1
	});
	$("[class*='styles_mobileNav']").toggleClass('visibleMobileNav', false);
	if ($(".site-bar #lock_display").length == 0) {
		// don't hide it if the DM is watching
		$(".site-bar").css({
			"display": "none",
			"z-index": -1
		});
	}
	$("#sheet_resize_button").hide();
	$('#sheet_button').find(".ddbc-tab-options__header-heading").removeClass("ddbc-tab-options__header-heading--is-active");
	
	if (window.innerWidth < 1024 && window.reopenPanel == true){
		delete window.reopenPanel;
		show_sidebar();
	}
}
function minimize_player_sheet(){
	$('#sheet').dblclick()
}

/**
 * When playing on the characters page, this will toggle the width of the character sheet.
 * When not on the characters page, `init_sheet` injects a button to handle the iframe resizing.
 */
function toggle_player_sheet_size() {
	if (is_player_sheet_full_width()) {
		player_sheet_layout = "thin";
	} else {
		player_sheet_layout = "full";
	}
	reposition_player_sheet();
}

/**
 * If the window size changes, or if they open peerVideo, or anything like that, we want to update the character sheet css without toggling the size.
 * This is explicitly the opposite behavior as toggle_player_sheet_size().
 */
function reposition_player_sheet() {

	let sidebarWidth = is_sidebar_visible() ? get_sidebar_width() : 0;
	let playableSpace = window.innerWidth - sidebarWidth;
	let forceLayout = "none";

	// 1200 is a DDB cutoff, they resize everything when the window crosses this threshold
	// 1024 is a DDB cutoff, they re-layout everything like it's a tablet
	// 768 is a DDB cutoff, they re-layout everything like it's a phone

	if (playableSpace >= 1200) {
		$(".ct-character-sheet__inner").css({ "width": `1200px`, "left": "auto", "right": `${sidebarWidth}px` });
	} else if (window.innerWidth >= 1024 && playableSpace < 1200) {
		forceLayout = "thin";
		$(".ct-character-sheet__inner").css({ "left": "auto", "right": `${sidebarWidth}px` });
	} else {
		forceLayout = "full";
		$(".ct-character-sheet__inner").css({ "width": `100%`, "left": "0px", "right": `0px` });
		$(".ct-character-sheet-mobile__header").css({ "width": `100%`, "left": "0px", "right": `0px` });
		$(".ct-character-sheet-mobile").css({ "background": "white" });
	}

	if (forceLayout == "full") {
		resize_player_sheet_full_width();
	} else if (forceLayout == "thin") {
		resize_player_sheet_thin();
	} else if (is_player_sheet_full_width()) {
		resize_player_sheet_full_width();
	} else {
		resize_player_sheet_thin();
	}
}

var player_sheet_layout = "full"; // or thin
/**
 * When playing on the characters page, this will tell you if the character sheet is full width or thin.
 * When not on the characters page, `init_sheet` injects a button to handle the iframe resizing.
 */
function is_player_sheet_full_width() {
	return player_sheet_layout == "full";
}

/**
 * When playing on the characters page, this will resize the character sheet to full width.
 * When not on the characters page, `init_sheet` injects a button to handle the iframe resizing.
 */
function resize_player_sheet_full_width() {
	reset_character_sheet_css();
	player_sheet_layout = "full";
	adjust_site_bar();
}

/**
 * When playing on the characters page, this will resize the character sheet to a thinner version.
 * It rearranges a lot of the HTML to handle the thinner width.
 * When not on the characters page, `init_sheet` injects a button to handle the iframe resizing.
 */
function resize_player_sheet_thin() {
	reset_character_sheet_css();
	if (window.innerWidth < 1024) {
		noisy_log("resize_player_sheet_thin calling is setting full, and calling reposition_player_sheet");
		player_sheet_layout = "full";
		reposition_player_sheet();
		return;
	}

	let sheetWidth = "620px";
	let subsectionWidth = "50%";
	let inspirationLeft = "-184px";
	let proficiencyLeft = "-480px";
	let speedLeft = "-468px";
	let healthLeft = "-510px";
	let abilitiesLeft = "0px";
	let quickInfoTop = "105px";
	let subsectionsTop = "200px";
	let subsectionLeft = "auto";
	let skillsRight = "0px";
	let restTop = "20px";
	if (window.innerWidth < 1200) {
		sheetWidth = "550px";
		subsectionWidth = "45%";
		inspirationLeft = "-124px";
		proficiencyLeft = "-380px";
		speedLeft = "-354px";
		healthLeft = "-400px";
		abilitiesLeft = "15px";
		quickInfoTop = "82px";
		subsectionsTop = "172px";
		subsectionLeft = "2%";
		skillsRight = "2%";
		restTop = "8px";
	}

	$(".ct-character-sheet__inner").css({ "width": sheetWidth, "overflow-y": "auto", "overflow-x": "hidden" });
	$(".ct-subsections").css({ "display": "flex", "flex-direction": "column", "width": sheetWidth, "top": subsectionsTop });
	$(".ct-subsection").css({ "display": "flex", "top": "auto", "left": subsectionLeft, "width": subsectionWidth, "margin-bottom": "14px", "position": "relative" });
	$(".ct-subsection--skills").css({ "position": "absolute", "right": skillsRight, "left": "auto" });
	$(".ct-subsection--combat").css({ "position": "absolute", "top": "-100px", "width": "100%", "left": "0px", "right": "0px" });
	$(".ct-subsection--primary-box").css({ "width": "100%", "left": "0px", "right": "0px" });

	$(".ct-quick-info__abilities").css({ "position": "relative", "top": "0px", "left": abilitiesLeft });
	$(".ct-quick-info__inspiration").css({ "position": "relative", "top": "8px", "left": inspirationLeft });
	$(".ct-quick-info__box--proficiency").css({ "position": "relative", "top": quickInfoTop, "left": proficiencyLeft });
	$(".ct-quick-info__box--speed").css({ "position": "relative", "top": quickInfoTop, "left": speedLeft });
	$(".ct-quick-info__health").css({ "position": "relative", "top": quickInfoTop, "left": healthLeft });

	$(".ct-character-header-desktop__group--share").css({"visibility": "hidden", "width": "0px", "height": "0px"});
	$(".ct-character-header-desktop__group--builder").css({"visibility": "hidden", "width": "0px", "height": "0px"});

	$(".ct-character-header-desktop__group--short-rest").css({ "position": "absolute", "left": "auto", "top": restTop, "right": "130px" });
	$(".ct-character-header-desktop__group--long-rest").css({ "position": "absolute", "left": "auto", "top": restTop, "right": "20px" });
	$(".ct-character-header-desktop__group--short-rest .ct-character-header-desktop__button").css({ "padding": "2px 10px", "margin": "0px" });
	$(".ct-character-header-desktop__group--long-rest .ct-character-header-desktop__button").css({ "padding": "2px 10px", "margin": "0px" });
	$(".ct-character-header-desktop__group-tidbits").css({ "width": "60%" });


	$("[class*='styles_campaignSummary']").closest('[class*="styles_container"]').css({ "position": "relative", "top": "15px", "left": "auto", "right": "-10px", "margin-right": "0px" });
	let height = `${$.position?.scrollbarWidth() ? 512 - $.position.scrollbarWidth() : 512}px`
	let searchableHeight = `${$.position?.scrollbarWidth() ? 563 - $.position.scrollbarWidth() : 563}px`
  let containerHeight = `${$.position?.scrollbarWidth() ? 563 - $.position.scrollbarWidth() : 563}px`
  $('.ct-primary-box').css({
    '--content-height': height,
    '--container-height': containerHeight,
    '--searchable-height': searchableHeight,
    "height": "610px",
  });


	player_sheet_layout = "thin";

	adjust_site_bar();

}

/**
 * When playing on the characters page, this will clear any adjustments made by either resize functions,
 * leaving the HTML at a clean slate so we can cleanly adjust to either full width or thin.
 */
function reset_character_sheet_css() {
	$(".ct-sidebar__mask--visible").css({"visibility": "hidden", "width": "0px", "height": "0px"});
	$(".ct-subsections").removeAttr( 'style' );
	$(".ct-subsection").removeAttr( 'style' );
	$(".ct-subsection--skills").removeAttr( 'style' );
	$(".ct-subsection--combat").removeAttr( 'style' );
	$(".ct-subsection--primary-box").removeAttr( 'style' );

	$(".ct-quick-info__box--proficiency").removeAttr( 'style' );
	$(".ct-quick-info__box--speed").removeAttr( 'style' );
	$(".ct-quick-info__inspiration").removeAttr( 'style' );
	$(".ct-quick-info__health").removeAttr( 'style' );

	$(".ct-character-header-desktop__group--short-rest").removeAttr( 'style' );
	$(".ct-character-header-desktop__group--long-rest").removeAttr( 'style' );
	$(".ct-character-header-desktop__group--short-rest .ct-character-header-desktop__button").removeAttr( 'style' );
	$(".ct-character-header-desktop__group--long-rest .ct-character-header-desktop__button").removeAttr( 'style' );
	$(".ct-character-header-desktop__group-tidbits").removeAttr( 'style' );

	$("[class*='styles_campaignSummary']").closest('[class*="styles_container"]').removeAttr( 'style' );
	$(".ct-primary-box").removeAttr( 'style' );
	$(".ddbc-tab-options__content").removeAttr( 'style' );

	$(".ct-character-sheet__inner").css({"visibility": "visible", "overflow-x": "hidden"});

	$(".ddbc-character-tidbits__menu-callout").css({"visibility": "hidden", "width": "0px", "height": "0px"});
	let maxHeight = window.innerHeight - 26;
	if($.position?.scrollbarWidth()){
		maxHeight -= $.position.scrollbarWidth();
	}

	if ($("#peerVideo_container").length > 0) {
		maxHeight -= $("#peerVideo_container").height();
	}
	$(".ct-character-sheet__inner").css({
		"position": "fixed",
		"top": "30px",
		"background-image": $("body").css("background-image"),
		"background-position": "initial",
		"max-height": maxHeight,
		"overflow-y": "auto"
	});
	$(".ct-character-sheet-desktop").css({
		"height": maxHeight,
	});
	let scrollBarWidth = $.position.scrollbarWidth();
	$(".ct-sidebar").css({ "height": `calc(100vh - ${scrollBarWidth - 2}px)` });
	$(".ct-character-header-tablet").css({ "background": "rgba(0, 0, 0, 0.85)" });
}

/**
 * Check if sidebar is visible.
 * @returns Boolean
 */
function is_sidebar_visible() {
	return $("#hide_rightpanel").attr('data-visible') == 1;
}

/**
 * This will show/hide the sidebar regardless of which page we are playing on.
 */
function toggle_sidebar_visibility() {
	if (is_sidebar_visible() || (!window.DM && !is_spectator_page() && window.innerWidth < 1024 && $(`[class*='styles_mobileNav']>div`).length==0)) {
			hide_sidebar();
		} else {
			show_sidebar();
		}
}

/**
 * This will show the sidebar regardless of which page we are playing on.
 * It will also adjust the position of the character sheet .
 */
function show_sidebar(dispatchResize = true) {
	$('#avtt-sidebar-resize-handle').show();
	let toggleButton = $("#hide_rightpanel");
	toggleButton.addClass("point-right").removeClass("point-left");
	toggleButton.attr('data-visible', 1);
	window.showPanel = true;
	if (is_characters_page() && window.innerWidth < 1024) {
		if($(`[class*='styles_mobileNav']>div`).length > 0)
			$(`[class*='styles_mobileNav']>button`).click();
	} else {
		let sidebar = is_characters_page() ? $(".ct-sidebar__portal") : $(".sidebar--right");
		sidebar.css("transform", "translateX(0px)");		
	}
	
	if (is_characters_page()) {
		reposition_player_sheet();
	} else {
		$("#sheet").removeClass("sidebar_hidden");
	}
	
	$('#combat_carousel_container.tracker-list').toggleClass('sidebarClosed', false)
	$('canvas.dice-container, canvas.dice-rolling-panel__container, .roll-mod-container, canvas.streamer-canvas, #character-tools-target>canvas, .boss-hp-bar').css('--sidebar-width', get_sidebar_width() + 'px');

	if(dispatchResize)
		window.dispatchEvent(new Event('resize'));
	addGamelogPopoutButton()
}

window.childWindows = {};

function addGamelogPopoutButton(){
	$(`.glc-game-log>[class*='Container-Flex']>[class*='Title'] .popout-button`).remove();
	const gamelog_popout=$('<div class="popout-button"><svg xmlns="http://www.w3.org/2000/svg" height="18px" viewBox="0 0 24 24" width="18px" fill="#000000"><path d="M0 0h24v24H0V0z" fill="none"/><path d="M18 19H6c-.55 0-1-.45-1-1V6c0-.55.45-1 1-1h5c.55 0 1-.45 1-1s-.45-1-1-1H5c-1.11 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-6c0-.55-.45-1-1-1s-1 .45-1 1v5c0 .55-.45 1-1 1zM14 4c0 .55.45 1 1 1h2.59l-9.13 9.13c-.39.39-.39 1.02 0 1.41.39.39 1.02.39 1.41 0L19 6.41V9c0 .55.45 1 1 1s1-.45 1-1V4c0-.55-.45-1-1-1h-5c-.55 0-1 .45-1 1z"/></svg></div>');
	let windowTarget = `https://dndbeyond.com/campaigns/${window.find_game_id()}?id=${window.PLAYER_ID}&player_name=${window.PLAYER_NAME}&popoutgamelog=true`

	gamelog_popout.off().on("click",function(){
		const existingPopout = childWindows["Gamelog"];
		if (existingPopout && !existingPopout.closed) {
			existingPopout.focus();
			return;
		}
		popoutWindow("Gamelog", $("<div/>"), 400, 800, windowTarget);
		childWindows["Gamelog"].addEventListener('load', function() {
			waitForGamelogPopout(this);
		});
		childWindows["Gamelog"].pcs = window.pcs;
		childWindows["Gamelog"].TOKEN_OBJECTS = window.TOKEN_OBJECTS;
		childWindows["Gamelog"].ddbConfigJson = window.ddbConfigJson
		childWindows["Gamelog"].gameId = window.gameId;

	});
	
	const gamelogTitle = $(`.glc-game-log>[class*='Container-Flex']>[class*='Title']`);
	if(gamelogTitle.children('[class*="-Flex"]').length>0){
		gamelogTitle.children('[class*="-Flex"]').before(gamelog_popout);
	}
	else{
		gamelogTitle.append(gamelog_popout);
	}
	
}
// This will popout the selector and it's children. Use a unique name for windows you want to open seperately. If you want to override an open window use the same name.
function popoutWindow(name, cloneSelector, width=400, height=800, windowTarget=``){
	name = name.replace(/(\r\n|\n|\r)/gm, "").trim();
	const params = `scrollbars=no,resizable=yes,status=no,location=no,toolbar=no,menubar=no,
width=${width},height=${height},left=100,top=100`;
	childWindows[name] = window.open(windowTarget, name, params);
	childWindows[name].onbeforeunload = function(){
		closePopout(name);
	}
	function checkTitle() {
		if(childWindows[name].document && childWindows[name].document?.title != name){    
	    childWindows[name].document.title = name; 
	    setTimeout(checkTitle, 1000); 
	  }
	}	

	checkTitle();

	if (!windowTarget) {
		$(childWindows[name].document).find('body, head').empty();
		$(childWindows[name].document).find('body').append(cloneSelector.clone(true,true));
		$(childWindows[name].document).find('head').append($('link, style').clone());
		$(childWindows[name].document).find('a[href^="/"]').each(function() {
	        this.href = `https://dndbeyond.com${this.getAttribute("href")}`;
		});
	}
	return childWindows[name];
}
function waitForGamelogPopout(popout) {
	const popoutDocument = popout.document;
	let openedGamelog = false;
	let finished = false;
	const stopWaiting = function() {
		finished = true;
		observer.disconnect();
		clearInterval(readinessCheck);
		clearTimeout(timeout);
		popout.removeEventListener("pagehide", stopWaiting);
	};
	const checkReady = function() {
		if (finished) return;
		if (popout.closed || childWindows["Gamelog"] !== popout) {
			stopWaiting();
			return;
		}
		const gamelogButton = popoutDocument.querySelector(".gamelog-button, button[class*='gamelog-button']");
		if (!openedGamelog && gamelogButton) {
			openedGamelog = true;
			gamelogButton.click();
		}
		if (popout.MB &&
			popoutDocument.querySelector("body > div > .sidebar .glc-game-log #chat-text") &&
			$(".dice-roller").length > 0 &&
			$(".roll-mod-container").length > 0) {
			stopWaiting();
			popoutGamelogCleanup();
		}
	};
	const observer = new MutationObserver(checkReady);
	observer.observe(popoutDocument.documentElement, { childList: true, subtree: true });
	const readinessCheck = setInterval(checkReady, 250);
	const timeout = setTimeout(function() {
		stopWaiting();
		showError(new Error("Timed out waiting for the gamelog popout to initialize"), "Failed to set up gamelog popout");
	}, 60000);
	popout.addEventListener("pagehide", stopWaiting, { once: true });
	checkReady();
}
function popoutGamelogCleanup(){
	$(childWindows["Gamelog"].document).find("#popoutGamelogCleanup").remove();
	$(childWindows["Gamelog"].document).find('head').append($('link, style').clone());
	$(childWindows["Gamelog"].document).find('head').append(`<style id='popoutGamelogCleanup'>
		body{
			overflow: hidden !important;
		}

		body .sidebar__pane-content {
			--sidebar-width: 100%;
			max-width: 100% !important;
		}
		body.body-rpgcampaign-details .gamelogcontainer>.sidebar {
			top: 0 !important;
		}
		.sidebar__inner,
		.sidebar,
		.sidebar__pane-content,
		.glc-game-log{
		    width: 100% !important;
		    max-width: 100% !important;
		}
		.mfp-wrap {
	   		width: 100%;
	   		z-index: 100000;
		}
		.ddb-campaigns-detail-gamelog {
			visibility: hidden;
		}
		img.magnify{
			pointer-events:none;
		}
		.encounter-builder .sidebar {
		    top: 0 !important;
		    height: 100% !important;
		}
		.glc-game-log .popout-chat-text-wrapper select#chat-language {
		    position: relative !important;
		    inset: auto !important;
		    float: none !important;
		    flex: 0 0 24px;
		    width: 24px !important;
		    height: 30px !important;
		    margin: 0 0 0 -24px !important;
		    font-size: 0 !important;
		    appearance: auto !important;
		    -webkit-appearance: auto !important;
		}
		.glc-game-log .popout-chat-text-wrapper {
		    display: flex;
		    align-items: center;
		    position: relative;
		    box-sizing: border-box;
		    width: 100%;
		    padding: 0 20px !important;
		}
		.popout-chat-text-wrapper #chat-text {
		    box-sizing: border-box;
		    flex: 1 1 auto;
		    min-width: 0;
		    width: 100%;
		    padding-right: 28px;
		}
		.popout-dice-controls {
		    display: flex;
		    align-items: center;
		    flex-wrap: nowrap;
		    box-sizing: border-box;
		    width: 100%;
		    min-width: 0;
		    overflow: clip;
			padding: 0px 20px;
		}
		.popout-dice-controls > .dice-roller {
		    flex: 1 1 auto;
		    min-width: 0;
			max-width:290px;
		    width: auto !important;
		    justify-content: space-between;
		    overflow: visible;
		}
		.popout-dice-controls > .dice-roller > div {
		    flex: 0 1 34px;
		    min-width: 0;
		    width: 34px;
		    height: 40px;
		    overflow: visible;
		}
		.popout-dice-controls > .dice-roller > div img {
		    top: 3px;
		    width: 34px !important;
		    height: 34px !important;
		}
		.popout-dice-controls .dice-badge {
		    z-index: 12;
		    width: auto;
		    min-width: 22px;
		    height: 22px;
		    padding: 0 3px;
		    box-sizing: border-box;
		    overflow: visible;
		    text-overflow: clip;
		    font-size: 13px;
		    transform: scale(.8);
		}
		.popout-roll-mod-container.roll-mod-container.show {
		    position: relative !important;
		    inset: auto !important;
		    display: block !important;
		    flex: 0 0 60px;
		    width: 60px !important;
		    height: 60px !important;
		    min-width: 60px;
		    margin: 0 5px 0 24px !important;
		    padding: 0 !important;
		    opacity: 1 !important;
		}
		.popout-roll-mod-container #sendRoll.roll-button {
		    top: 0 !important;
		    bottom: auto !important;
		    left: 0 !important;
		    width: 40px !important;
		    height: 30px !important;
		    margin: 0 !important;
		    padding: 0 !important;
		}
		.gamelogcontainer{
			position:fixed;
		}
		body .gamelogcontainer .sidebar__pane-content{
			height: 100% !important;	
		}
		.popout-roll-mod-container #contextSelect {
		    top: 0 !important;
		    right: auto !important;
		    bottom: auto !important;
		    left: 40px !important;
		    width: 20px !important;
		    height: 30px !important;
		    margin: 0 !important;
		    padding: 0 !important;
		    border-radius: 0 10px 10px 0 !important;
		    --roll-arrow-width: 8px;
		    --roll-arrow-height: 5px;
		}
		.popout-roll-mod-container button.roll-button-mod {
		    position: absolute !important;
		    top: 34px !important;
		    bottom: auto !important;
		    height: 20px !important;
		    min-height: 20px !important;
		    padding: 0 !important;
		    color: #222;
		    font-size: 14px !important;
		    line-height: 20px !important;
		    transform: none !important;
		}
		.popout-roll-mod-container button.roll-button-mod.dis {
		    top: 20px !important;
		    left: -24px !important;
		    width: 20px !important;
		}
		.popout-roll-mod-container button.roll-button-mod.adv {
		    top: 0 !important;
		    left: -24px !important;
		    width: 20px !important;
		}
		.popout-roll-mod-container button.roll-button-mod.minus {
		    left: 0 !important;
		    width: 18px !important;
		}
		.popout-roll-mod-container input.roll-input-mod {
		    position: absolute !important;
		    top: 34px !important;
		    left: 18px !important;
		    width: 24px !important;
		    height: 20px !important;
		    min-height: 20px !important;
		    box-sizing: border-box !important;
		    padding: 0 !important;
		    color: #222;
		    font-size: 12px !important;
		    line-height: 20px !important;
		}
		.popout-roll-mod-container button.roll-button-mod.plus {
		    left: 42px !important;
		    width: 18px !important;
		}
	</style>`);
	$(childWindows["Gamelog"].document).find(".sidebar__control-group--lock button").click();
	removeFromPopoutWindow("Gamelog", ".dice-roller");
	removeFromPopoutWindow("Gamelog", ".sidebar-panel-content:not('.glc-game-log')");
	removeFromPopoutWindow("Gamelog", ".chat-text-wrapper");
	removeFromPopoutWindow("Gamelog", "#chat-language");
	removeFromPopoutWindow("Gamelog", ".avtt-sidebar-controls");
	removeFromPopoutWindow("Gamelog", ".sidebar__control");
	removeFromPopoutWindow("Gamelog", ".clear-dice");
	$(childWindows["Gamelog"].document).find("body>div>.sidebar").parent().toggleClass("gamelogcontainer", true);
	let gamelogMessageBroker = $(childWindows["Gamelog"].document).find(".ddb-campaigns-detail-gamelog").clone(true, true)
	removeFromPopoutWindow("Gamelog", "body>*:not(.gamelogcontainer):not(.sidebar-panel-loading-indicator)");
	removeFromPopoutWindow("Gamelog", "iframe");
	$(childWindows["Gamelog"].document).find("body").append(gamelogMessageBroker);
	const popoutChatWrapper = $(".chat-text-wrapper").clone(true, true).addClass("popout-chat-text-wrapper");
	popoutChatWrapper.find("#chat-language").remove();
	const popoutChatLanguage = $("#chat-language").clone(true, true);
	popoutChatLanguage.each(function() {
		this.style.removeProperty("appearance");
		this.style.removeProperty("-webkit-appearance");
		this.style.removeProperty("-moz-appearance");
	});
	popoutChatWrapper.append(popoutChatLanguage);
	$(childWindows["Gamelog"].document).find(".glc-game-log").append(popoutChatWrapper);
	popoutChatLanguage.off('change.value').on('change.value', function(){
		$("#chat-language").val($(this).val());
	})
	const popoutDocument = childWindows["Gamelog"].document;
	const diceControls = $('<div class="popout-dice-controls"></div>');
	const diceRoller = $(".dice-roller").first().clone(false);
	const popoutDice = diceRoller.find("> div img");
	popoutDice.removeAttr("data-count").each(function() {
		$(this).parent().find(".dice-badge").remove();
	});

	const rollModifiers = $(".roll-mod-container").first().clone(false)
		.addClass("show popout-roll-mod-container");
	const modifierInput = rollModifiers.find(".roll-input-mod").val(0);

	let popoutAdvDis;
	const clearPopoutDice = function() {
		popoutDice.removeAttr("data-count");
		popoutDice.parent().find(".dice-badge").remove();
		modifierInput.val(0);
	};
	const getPopoutExpression = function() {
		const positiveTerms = [];
		const negativeTerms = [];
		popoutDice.each(function() {
			const count = parseInt($(this).attr("data-count"));
			if (Number.isNaN(count) || count === 0) {
				return;
			}
			const term = `${Math.abs(count)}${$(this).attr("alt")}`;
			(count < 0 ? negativeTerms : positiveTerms).push(term);
		});

		let expression = positiveTerms.join("+");
		negativeTerms.forEach(term => {
			expression = expression ? `${expression}-${term}` : `0-${term}`;
		});
		if (!expression) {
			expression = "1d20";
		}
		const modifier = parseInt(modifierInput.val()) || 0;
		expression += modifier < 0 ? `${modifier}` : `+${modifier}`;
		if (popoutAdvDis !== undefined) {
			expression = `{${expression},${expression}}${popoutAdvDis}1`;
		}
		popoutAdvDis = undefined;
		return expression;
	};
	const rollOptions = {
		onRollComplete: clearPopoutDice
	};
	const showPopoutContextMenu = function(e) {
		const expression = getPopoutExpression();
		if (!/^1d20/i.test(expression)) {
			damage_dice_context_menu(expression, "", undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, rollOptions)
				.present(e.clientY - 15, e.clientX + 45, popoutDocument);
		} else {
			standard_dice_context_menu(expression, "", undefined, undefined, undefined, undefined, undefined, undefined, rollOptions)
				.present(e.clientY - 15, e.clientX + 48, popoutDocument);
		}
	};
	const popoutRollButton = rollModifiers.find("button#sendRoll");
	popoutRollButton.on("pointerdown.popoutRoll", function(e) {
		if (e.button === 2) return;
		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
		window.diceRoller.roll(new DiceRoll(getPopoutExpression()));
		clearPopoutDice();
	}).on("contextmenu.popoutRoll", function(e) {
		e.preventDefault();
		showPopoutContextMenu(e);
	});

	rollModifiers.find("button.roll-button-mod").on("pointerdown.popoutRoll", function(e) {
		if (e.button === 2) return;
		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
		const $button = $(this);
		if ($button.hasClass("minus")) {
			modifierInput.val((parseInt(modifierInput.val()) || 0) - 1);
		} else if ($button.hasClass("plus")) {
			modifierInput.val((parseInt(modifierInput.val()) || 0) + 1);
		} else if ($button.hasClass("adv")) {
			popoutAdvDis = "kh";
			popoutRollButton.trigger("pointerdown", { button: 0 });
		} else if ($button.hasClass("dis")) {
			popoutAdvDis = "kl";
			popoutRollButton.trigger("pointerdown", { button: 0 });
		}
	});

	rollModifiers.find("#contextSelect").on("click.popoutRoll contextmenu.popoutRoll", function(e) {
		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
	}).on("pointerdown.popoutRoll", function(e) {
		e.preventDefault();
		e.stopPropagation();
		e.stopImmediatePropagation();
		showPopoutContextMenu(e);
	});

	popoutDice.on("click.popoutRoll", function() {
		const $die = $(this);
		const nextCount = parseInt($die.attr("data-count")) || 0;
		update_dice_badge($die, nextCount + 1);
	}).on("contextmenu.popoutRoll", function(e) {
		e.preventDefault();
		const $die = $(this);
		const currentCount = parseInt($die.attr("data-count")) || 0;
		update_dice_badge($die, currentCount - 1);
	});

	diceControls.append(rollModifiers, diceRoller);
	$(popoutDocument).find(".glc-game-log").append(diceControls);
	setTimeout(function(){removeFromPopoutWindow("Gamelog", "body>.sidebar-panel-loading-indicator")}, 200);
}
function updatePopoutWindow(name, cloneSelector){
	name = name.replace(/(\r\n|\n|\r)/gm, "").trim();
	if(!childWindows[name])
		return;
	$(childWindows[name].document).find('body').empty();
	$(childWindows[name].document).find('body').append(cloneSelector.clone(true,true));
	$(childWindows[name].document).find('a[href^="/"]').each(function() {
        this.href = `https://dndbeyond.com${this.getAttribute("href")}`;
	});
	return childWindows[name];
}
function removeFromPopoutWindow(name, selector){
	name = name.replace(/(\r\n|\n|\r)/gm, "").trim();
	if(!childWindows[name])
		return;
	$(childWindows[name].document).find(selector).remove();
	return childWindows[name];
}
function closePopout(name){
	clear_popout_stat_block(name);
	window.JOURNAL?.clear_popout_note(name);
	if(childWindows[name]){
		childWindows[name].close();
		delete childWindows[name];
	}
}
/**
 * This will hide the sidebar regardless of which page we are playing on.
 * It will also adjust the position of the character sheet .
 */
function hide_sidebar(triggerResize = true) {
	let toggleButton = $("#hide_rightpanel");
	toggleButton.addClass("point-left").removeClass("point-right");
	toggleButton.attr('data-visible', 0);
	window.showPanel = false;
	$('#avtt-sidebar-resize-handle').hide();
	if (is_characters_page() && window.innerWidth < 1024) {
		if($(`[class*='styles_mobileNav']>div`).length == 0)
			$(`[class*='styles_mobileNav']>button`).click();
		
	} else {
		let sidebar = is_characters_page() ? $(".ct-sidebar__portal") : $(".sidebar--right");
		sidebar.css("transform", `translateX(${get_sidebar_width()}px)`);	
	}
	
	if (is_characters_page()) {
		reposition_player_sheet();
	} else {
		$("#sheet").addClass("sidebar_hidden");
	}

	$('#combat_carousel_container.tracker-list').toggleClass('sidebarClosed', true)
	$('canvas.dice-container, canvas.dice-rolling-panel__container, .roll-mod-container, canvas.streamer-canvas, #character-tools-target>canvas, .boss-hp-bar').css('--sidebar-width', '0px');

	if(triggerResize)
		window.dispatchEvent(new Event('resize'));
}

/**
 * Adjusts the sidebar size.
 * @returns void
 */
function adjust_site_bar() {
	if (!is_characters_page()) {
		return;
	}

	let fullWidth = "100%";
	if (!is_player_sheet_full_width()) {
		let sheetWidth =  window.innerWidth < 1200 ? 550 : 620;
		let sidebarWidth = is_sidebar_visible() ? get_sidebar_width() : 0;
		fullWidth = `${sheetWidth + sidebarWidth}px`;
	}

	$(".site-bar").children().hide();
	let lockDisplay = $(".site-bar #lock_display"); // is the DM looking at this sheet?
	if (lockDisplay.length > 0) {
		$(".site-bar #lock_display").show();
		fullWidth = "100%"; // when the DM is viewing, cover the entire thing
	}

	noisy_log(`adjust_site_bar setting width to ${fullWidth}`);
	$(".site-bar").css({
		"position": "fixed",
		"height": "30px",
		"left": "auto",
		"right": "0px",
		"width": fullWidth
	});

	if (is_player_sheet_open() || lockDisplay.length > 0) {
		$(".site-bar").css({
			"visibility": "visible",
			"z-index": 1
		});
	} else {
		$(".site-bar").css({
			"visibility": "hidden",
			"z-index": -1
		});
	}
}
