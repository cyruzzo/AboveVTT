const TOKEN_COLORS = ["1A6AFF", "FF7433", "FFD433", "884DFF", "5F0404", "EC8AFF", "00E5FF",
					"000000", "F032E6", "911EB4", //END OF NEW COLORS
					"800000", "008000", "000080", "808000", "800080", "008080", "808080", "C00000", "00C000", "0000C0",
					"C0C000", "C000C0", "00C0C0", "C0C0C0", "400000", "004000", "000040",
					"404000", "400040", "004040", "404040", "200000", "002000", "000020",
					"202000", "200020", "002020", "202020", "600000", "006000", "000060",
					"606000", "600060", "006060", "606060", "A00000", "00A000", "0000A0",
					"A0A000", "A000A0", "00A0A0", "A0A0A0", "E00000", "00E000", "0000E0",
					"E0E000", "E000E0", "00E0E0", "E0E0E0"];

const availableToAoe = [
	"hidden",
	"locked", 
	"restrictPlayerMove",
	"revealname",
	"revealInFog",
	"lockRestrictDrop",
	"underDarkness"
];

//reused transform definition
const imageTransform = 'scale(var(--token-scale)) rotate(calc(var(--token-rotation) + var(--token-heading))) scaleX(var(--token-flip-x, 1))';
function tokenFlipX(token) { return ((token.options.tokenFlip || 0) & 1) ? -1 : 1; }

// Local cone clips travel with the aura; the parent retains the stationary wall clip.
function tokenConeClipPath(width, height, angle, rotation = 0) {
	const parsedAngle = Number.parseFloat(angle);
	if(!Number.isFinite(parsedAngle) || parsedAngle >= 360) return 'none';
	const coneWidth = Math.max(0, parsedAngle);
	const center = 90 + (Number.parseFloat(rotation) || 0);
	const start = center - coneWidth / 2;
	const outerRadius = Math.hypot(width, height) / 2 + 1;
	const centerRadius = Math.min(3, outerRadius);
	const angles = [];
	for(let offset = 0; offset < 360; offset += 5) angles.push(offset);
	angles.push(coneWidth);
	const points = [];
	const addPoint = (offset, radius) => {
		const radians = (start + offset) * Math.PI / 180;
		points.push(`${width / 2 + Math.cos(radians) * radius}px ${height / 2 + Math.sin(radians) * radius}px`);
	};
	if(coneWidth > 0) addPoint(0, centerRadius);
	for(const offset of [...new Set(angles)].sort((a, b) => a - b)){
		addPoint(offset, coneWidth > 0 && offset <= coneWidth ? outerRadius : centerRadius);
		if(coneWidth > 0 && offset === coneWidth) addPoint(offset, centerRadius);
	}
	return `polygon(${points.join(', ')})`;
}

function updateTokenConeClips(options) {
	document.querySelectorAll(`.aura-element-container-clip[id='${options.id}'] .aura-element`).forEach(element => {
		const angle = element.parentElement.classList.contains('light') ? options.lightAngle : options.visionAngle;
		// Round auras already rotate in CSS; square auras explicitly disable that rotation.
		const cssRotation = Number.parseFloat(getComputedStyle(element).rotate) || 0;
		const localRotation = (Number.parseFloat(options.rotation) || 0) - cssRotation;
		element.style.clipPath = tokenConeClipPath(parseFloat(element.style.width), parseFloat(element.style.height), angle, localRotation);
	});
}
let lightFrameQueued = false;
let pendingLightDarknessMoved = false;
const throttleLight = throttle((darknessMoved = false) => {
	pendingLightDarknessMoved = darknessMoved;

	if (lightFrameQueued || window.LOADING) {
		return;
	}

	lightFrameQueued = true;

	requestAnimationFrame(() => {

		try{
			if(!window.walls || window.walls?.length < 5) 
				redraw_light_walls();		

			redraw_light(pendingLightDarknessMoved, 1000);
			lightFrameQueued = false;
		}
		catch{
			lightFrameQueued = false;
		}
	});
}, 1000/30);

let tokenCheckQueued = false;
const throttleTokenCheck = throttle(()=>{
	if(tokenCheckQueued)
		return;
	tokenCheckQueued = true;
	requestAnimationFrame(() =>{
		try{
			do_check_token_visibility();
			tokenCheckQueued = false;
		}
		catch{
			tokenCheckQueued = false;
		}
	})
}, 1000/8);

const debounceStoreExplored = mydebounce((exploredCanvas, sceneId) => {		
	let dataURI = exploredCanvas.toDataURL('image/jpg')

	let storeImage = gameIndexedDb.transaction([`exploredData`], "readwrite")
	let objectStore = storeImage.objectStore(`exploredData`)
	let deleteRequest = objectStore.delete(`explore${window.gameId}${sceneId}`);
	deleteRequest.onsuccess = (event) => {
		const objectStoreRequest = objectStore.add({ exploredId: `explore${window.gameId}${sceneId}`, 'exploredData': dataURI});
	};
	deleteRequest.onerror = (event) => {
		const objectStoreRequest = objectStore.add({ exploredId: `explore${window.gameId}${sceneId}`, 'exploredData': dataURI});
	};
}, 5000)
var debounceLightChecks = mydebounce((darknessMoved = false) => {		
		if(window.DRAGGING || window.LOADING)
			return;
		
		requestAnimationFrame(()=>{
			if (!window.walls || window.walls?.length < 5)
				redraw_light_walls();	
			
			if(darknessMoved === true)
				redraw_drawn_light(darknessMoved);

			redraw_light(darknessMoved)
		});
		
		debounceAudioChecks();
		
}, 20);

var debounceAudioChecks = mydebounce(() => {
	checkAudioVolume();
}, 20)

var longDebounceLightChecks = mydebounce((darknessMoved = false) => {		
		if(window.DRAGGING || window.LOADING)
			return;

		requestAnimationFrame(()=>{
			if (!window.walls || window.walls?.length < 5)
				redraw_light_walls();	
		
			if(darknessMoved === true)
				redraw_drawn_light(darknessMoved);
			redraw_light(darknessMoved)
		});
		debounceAudioChecks();
}, 300);

function get_token_by_id(tokenId){
  return window.TOKEN_OBJECTS?.[tokenId] || window.all_token_objects?.[tokenId];
}
function random_token_color() {
	const randomColorIndex = getRandomInt(0, TOKEN_COLORS.length);
	return "#" + TOKEN_COLORS[randomColorIndex];
}
function update_boss_hp_bars(){
	const bossHpBars = $(".boss-hp-bar");
	for(let i = 0; i < bossHpBars.length; i++){
		const bossHpBar = bossHpBars[i];
		const tokenId = $(bossHpBar).attr("data-id");
		const token = tokenId ? window.TOKEN_OBJECTS[tokenId] : null;
		if(token){
			token.update_health_aura();
		}
	}
}
class Token {

	// Defines how many token-sizes a token is allowed to be moved outside of the scene.
	SCENE_MOVE_GRID_PADDING_MULTIPLIER = 1;
	MIN_TOKEN_SIZE = 25;
	MAX_TOKEN_SIZE = 1000;

	constructor(options) {
		this.selected = false;
		this.options = options;

		this.doing_highlight = false;
		if (typeof this.options.size == "undefined") {
			this.options.size = window.CURRENT_SCENE_DATA.hpps; // one grid square
		}
		if (typeof options.custom_conditions == "undefined") {
			this.options.custom_conditions = [];
		}
		if (typeof options.conditions == "undefined") {
			this.options.conditions = [];
		}
		if(!this.options.hitPointInfo){
			this.options.hitPointInfo = {
				"maximum": this.options.max_hp ?? 0,
				"current": this.options.hp ?? 0,
				"temp": this.options.temp_hp ?? 0
			}
		}
		delete this.options.max_hp;
		delete this.options.hp;
		delete this.options.temp_hp;
	}

	/** @return {number} the total of this token's HP and temp HP */
	get hp() {
		return this.baseHp + this.tempHp;
	}
	set hp(newValue) {
		this.baseHp = newValue;
	}
	set totalHp(newValue) {
		if(newValue > this.maxHp){
			if(this.tempHp > 0){
				if(newValue < this.hp){
					this.tempHp = Math.max(0, this.tempHp - (this.hp - newValue));
					this.baseHp = (newValue - this.tempHp);
				} else if(this.baseHp < this.maxHp){
					this.baseHp = newValue - this.tempHp < this.maxHp ? newValue - this.tempHp : this.maxHp;
				} else{
					this.tempHp = newValue - this.maxHp; // assume if full health they are adding temp hp.
				}
			} else {
				if(newValue > this.hp && this.baseHp < this.maxHp){
					this.baseHp = this.maxHp;
				}
				else{
					this.tempHp = newValue - this.maxHp;
				}
			}
		} else if(this.tempHp > 0 && newValue < this.hp){
			this.tempHp = Math.max(0, this.tempHp - (this.hp - newValue));
			this.baseHp = (newValue - this.tempHp);
		} else{
			this.baseHp = newValue - this.tempHp;
		}
	}

	/** @return {number} the percentage of this token's base HP divided by it's max hp */
	get hpPercentage() {
		// If we choose to include tempHp in this calculation, we need to make sure functions like token_health_aura can handle percentages that are greater than 100%
		return Math.round((this.baseHp / this.maxHp) * 100)
	}

	/** @return {number} the value of this token's HP without adding temp HP */
	get baseHp() {
		if (!isNaN(this.options.hitPointInfo?.current)) {
			return parseInt(this.options.hitPointInfo.current);
		} 
		return 0;
	}
	set baseHp(newValue) {
		let currentHP = this.baseHp;
		if (this.options.hitPointInfo) {
			this.options.hitPointInfo.current = Math.min(this.maxHp, newValue);
		} else {
			this.options.hitPointInfo = {
				maximum: this.maxHp,
				current: Math.min(this.maxHp, newValue),
				temp: this.tempHp
			};
		}
		if(window.DM && currentHP > newValue && this.hasCondition("Concentration(Reminder)")){
			// CONCENTRATION REMINDER
			let msgdata = {
				player: this.options.name,
				img: parse_img(this.options.imgsrc),
				text: `<b>Check for concentration! If damage was from a single source DC ${Math.floor((currentHP - newValue) / 2) > 10 ? Math.floor((currentHP - newValue)/2) : 10}</b>`,
			};
			window.MB.inject_chat(msgdata);
		}
	}


	/** @return {number} the value of this token's temp HP */
	get tempHp() {
		if (!isNaN(this.options.hitPointInfo?.temp)) {
			return parseInt(this.options.hitPointInfo.temp);
		}
		return 0;
	}
	set tempHp(newValue) {
		if (this.options.hitPointInfo) {
			this.options.hitPointInfo.temp = newValue;
		} else {
			this.options.hitPointInfo = {
				maximum: this.maxHp,
				current: this.baseHp,
				temp: newValue
			};
		}

	}

	/** @return {number} the percentage of this token's temp HP divided by it's max hp */
	get tempHpPercentage() {
		return Math.round((this.tempHp / this.maxHp) * 100);
	}

	/** @return {number} the value of this token's max HP */
	get maxHp() {
		if (!isNaN(this.options.hitPointInfo?.maximum)) {
			return parseInt(this.options.hitPointInfo.maximum);
		}
		return 0;
	}
	set maxHp(newValue) {
		if (this.options.hitPointInfo) {
			this.options.hitPointInfo.maximum = newValue;
		} else {
			this.options.hitPointInfo = {
				maximum: newValue,
				current: this.baseHp,
				temp: this.tempHp
			};
		}
	}

	/** @return {number} the value of this token's AC */
	get ac() {
		if (!isNaN(this.options.armorClass)) {
			return parseInt(this.options.armorClass);
		} 
		return 0;
	}
	set ac(newValue) {
		this.options.armorClass = newValue;
	}

	/** @return {string[]} the names of the conditions currently active on the token */
	get conditions() {
		return this.options.conditions.map(c => {
			if (typeof c === "string") {
				return c;
			} else if (c.constructor === Object) {
				if (c.level) {
					return c.level > 0 ? `${c.name} (Level ${c.level})` : undefined; // only return levels greater than 0. This is probably only Exhaustion
				}
				return c.name;
			}
		}).filter(c => c); // remove undefined and empty strings
	}
	async removeAlternativeImage(imageUrl) {
		if (this.options.alternativeImages === undefined) {
			return;
		}
		let index = this.options.alternativeImages.findIndex(i => i === imageUrl);
		if (typeof index === "number" && index >= 0) {
			if (this.options.alternativeImagesCustomizations != undefined)
				delete this.options.alternativeImagesCustomizations[this.options.alternativeImages[index]];
			this.options.alternativeImages.splice(index, 1);
		}
		const parsed = await parse_img(imageUrl);
		let parsedIndex = this.options.alternativeImages.findIndex(i => parse_img(i) === parsed);
		if (typeof parsedIndex === "number" && parsedIndex >= 0) {
			if (this.options.alternativeImagesCustomizations != undefined)
				delete this.options.alternativeImagesCustomizations[this.options.alternativeImages[parsedIndex]];
			this.options.alternativeImages.splice(parsedIndex, 1);
		}
	}
	stopAnimation(){
		const tok = $(`#tokens div[data-id="${this.options.id}"]`);
		if (tok.length === 0) {
			this.update_opacity(undefined);
			return;
		}

		tok.stop(true, true);
		this.doing_highlight = false;
		this.update_opacity(tok, false);
		debounceLightChecks();
	}
	moveToTop(){
		const selfId = this.options.id;
		$(".token").each(function () {
			let tokenId = $(this).attr('data-id');
			let tokenzindexdiff = window.TOKEN_OBJECTS[tokenId].options.zindexdiff;
			if (tokenzindexdiff >= window.TOKEN_OBJECTS[selfId].options.zindexdiff && tokenId != selfId) {
				window.TOKEN_OBJECTS[selfId].options.zindexdiff = tokenzindexdiff + 1;
			}
		});
		this.place_sync_persist();
	}
	moveToBottom() {
		const selfId = this.options.id;
		$(".token").each(function () {
			let tokenId = $(this).attr('data-id');
			let tokenzindexdiff = window.TOKEN_OBJECTS[tokenId].options.zindexdiff;
			if (tokenzindexdiff <= window.TOKEN_OBJECTS[selfId].options.zindexdiff && tokenId != selfId) {
				window.TOKEN_OBJECTS[selfId].options.zindexdiff = Math.max(tokenzindexdiff - 1, -5000);
			}	
		});
		this.place_sync_persist();
	}

	isLineAoe() {
		// 1 being a single square which is usually 5ft
		return (this.options.size === "" || this.options.size === 0) && ((this.options.gridWidth === 1 && this.options.gridHeight > 0) || this.options.lineAoe == '1')
	}

	isAoe() {
		return this.options.imgsrc?.startsWith("class")
	}

	isPlayer() {
		// player tokens have ids with a structure like "/profile/username/characters/someId" or "characters/someId"
		// monster tokens have a uuid for their id
		return is_player_id(this.options.id);
	}
	isCurrentPlayer() {
		return this.isPlayer() && this.options.id.endsWith(`characters/${window.PLAYER_ID}`)
	}

	isMonster() {
		if (this.options.monster === undefined || this.options.monster == 'customStat') {
			return false;
		} else if (typeof this.options.monster === "string") {
			return this.options.monster.length > 0;
		} else if (typeof this.options.monster === "number") {
			return this.options.monster > 0;
		} else {
			return false;
		}
	}

	// number of grid spaces. eg: 0.5 for tiny, 1 for small/medium, 2 for large, etc
	numberOfGridSpaces() {		
		try {
			const w = parseFloat(this.options.gridWidth);
			const h = parseFloat(this.options.gridHeight);
			const tokenAdjustedSize = this.options.size / ((!window.CURRENT_SCENE_DATA.scaleAdjustment) ?
				1 : Math.max(window.CURRENT_SCENE_DATA.scaleAdjustment.x, window.CURRENT_SCENE_DATA.scaleAdjustment.y));

			return { width: Math.max(0.5,
				        !isNaN(w) ? w : 
						(+((tokenAdjustedSize / parseFloat(window.CURRENT_SCENE_DATA.hpps)) || 1).toFixed(2))),
				height: Math.max(0.5,
					!isNaN(h) ? h :
						(+((tokenAdjustedSize / parseFloat(window.CURRENT_SCENE_DATA.vpps)) || 1).toFixed(2)))				
				
			};
		} catch (error) {
			console.warn("Failed to parse gridSize for token", this, error);
			return {width: 1, height: 1};
		}
	}
	
	// number of pixels
	sizeWidth() {
		let w = parseFloat(this.options.gridWidth);
		if (isNaN(w)) return this.options.size;
		return Math.round(parseInt(window.CURRENT_SCENE_DATA.hpps) * w);
	}
	// number of pixels
	sizeHeight() {
		let h = parseFloat(this.options.gridHeight);
		if (isNaN(h)) return this.options.size;
		return Math.round(parseInt(window.CURRENT_SCENE_DATA.vpps) * h);
	}

	hasCondition(conditionName) {
		return this.conditions.includes(conditionName) || this.options.custom_conditions.some(e => e.name === conditionName);
	}
	conditionDuration(conditionName) {
		let c = this.options.conditions.find(c => c.name == conditionName) || this.options.custom_conditions.find(c => c.name == conditionName);
		return c?.duration;
	}
	addCondition(conditionName, text='') {
	    if (this.hasCondition(conditionName)) {
	        // already did
	        return;
	    }
	    if (STANDARD_CONDITIONS.includes(conditionName)) {
	        if (this.isPlayer()) {	        
				if(this.isCurrentPlayer()){
					this.options.conditions.push({ name: conditionName });
					if (!window.all_token_objects[this.options.id].options.conditions.some(d => d.name == conditionName))
						window.all_token_objects[this.options.id].options.conditions.push({ name: conditionName });
					click_condition(conditionName);
				}
				else{
				   window.MB.inject_chat({
		                player: window.PLAYER_NAME,
		                img: window.PLAYER_IMG,
		                text: `<span class="flex-wrap-center-chat-message">${window.PLAYER_NAME} would like you to set<span style="margin-left: 3px; display: inline-block; font-weight: 700;">${conditionName}</span>.<br/><br/><button class="set-conditions-button">Toggle ${conditionName} ON</button></div>`,
		                whisper: this.options.name
		            });	
				}        
	        } else {
				this.options.conditions.push({ name: conditionName });
				if (!window.all_token_objects[this.options.id].options.conditions.some(d => d.name == conditionName))
					window.all_token_objects[this.options.id].options.conditions.push({ name: conditionName });
	        }
	    } else {
	    	let condition = {
	    		'name': conditionName,
	    		'text': text
	    	}
			this.options.custom_conditions.push(condition);
			if (!window.all_token_objects[this.options.id].options.custom_conditions.some(d => d.name == conditionName))
				window.all_token_objects[this.options.id].options.custom_conditions.push(condition);
	    }
	}
	
	removeCondition(conditionName) {
		if (STANDARD_CONDITIONS.includes(conditionName)) {
			if (this.isPlayer()) {
				if(this.isCurrentPlayer()){
					this.options.conditions = this.options.conditions.filter(c => {
						if (typeof c === "string") {
							return c !== conditionName;
						} else {
							return c?.name !== conditionName;
						}
					});
					window.all_token_objects[this.options.id].options.conditions = window.all_token_objects[this.options.id].options.conditions.filter(c => {
						if (typeof c === "string") {
							return c !== conditionName;
						} else {
							return c?.name !== conditionName;
						}
					});
					click_condition(conditionName, false);
				}
				else{

					window.MB.inject_chat({
						player: window.PLAYER_NAME,
						img: window.PLAYER_IMG,
						text: `<span class="flex-wrap-center-chat-message">${window.PLAYER_NAME} would like you to remove <span style="margin-left: 3px; display: inline-block; font-weight: 700;">${conditionName}</span>.<br/><br/><button class="remove-conditions-button">Toggle ${conditionName} OFF</button></div>`,
						whisper: this.options.name
					});
				}
			} else {
				
				this.options.conditions = this.options.conditions.filter(c => {
					if (typeof c === "string") {
						return c !== conditionName;
					} else {
						return c?.name !== conditionName;
					}
				});
				window.all_token_objects[this.options.id].options.conditions = this.options.conditions.filter(c => {
					if (typeof c === "string") {
						return c !== conditionName;
					} else {
						return c?.name !== conditionName;
					}
				});
			}
		} else {
			array_remove_index_by_value(this.options.custom_conditions, conditionName);
			array_remove_index_by_value(window.all_token_objects[this.options.id].options.custom_conditions, conditionName);
		}
	}
	isInCombatTracker() {
		return ct_list_tokens().includes(this.options.id);
	}
	getCustomPcUrl(){
		if(!this.options.statBlock){
			return {};
		}
		const customStatBlock = window.JOURNAL.notes[this.options.statBlock]?.text;
		const pcURL = customStatBlock != undefined ? $(`<div>${customStatBlock}</div>`).find('.custom-pc-sheet.custom-stat').text() : undefined;
		return {customStatBlock, pcURL};
	}
	size(newSize, linewidth=false) {

		let originalOrigin;
		if(this.isAoe()){
			originalOrigin = getOrigin(window.TOKEN_OBJECTS[this.options.id]);
		}
		this.MAX_TOKEN_SIZE = Math.max(window.CURRENT_SCENE_DATA.width*window.CURRENT_SCENE_DATA.scale_factor, window.CURRENT_SCENE_DATA.height*window.CURRENT_SCENE_DATA.scale_factor);

		// Clamp token size to min/max token size
		newSize = clamp(newSize, this.MIN_TOKEN_SIZE, this.MAX_TOKEN_SIZE);

		this.update_from_page();
		if(this.isLineAoe() && linewidth == true){
			this.options.gridWidth = newSize / parseFloat(window.CURRENT_SCENE_DATA.hpps);
		}
		else if(this.isLineAoe()) {
			// token is not proportional such as a line aoe token
			this.options.gridHeight = newSize / parseFloat(window.CURRENT_SCENE_DATA.hpps);
		}
		else {
			this.options.size = newSize;
			this.options.gridSquares = newSize / parseFloat(window.CURRENT_SCENE_DATA.hpps);
		}

		if(this.isAoe()){
			let token = $("#tokens").find(`div[data-id='${this.options.id}']`);
			token.css({
				width: this.sizeWidth(),
				height: this.sizeHeight()
			});			
			let origin = getOrigin(window.TOKEN_OBJECTS[this.options.id]);
			let dx = origin.x - originalOrigin.x;
			let dy = origin.y - originalOrigin.y;				
			
			this.options.left = `${parseFloat(this.options.left) - dx}px`;
			this.options.top = `${parseFloat(this.options.top) - dy}px`;
			this.place(0);
			this.sync()
		}
		else{
			this.place_sync_persist()
		}
	}

	imageSize(imageScale) {
		this.update_from_page();
		this.options.imageSize = imageScale;
		this.place_sync_persist()
	}

	hide() {
		this.update_from_page();
		this.options.hidden = true;
		if(this.options.ct_show !== undefined){//this is required as if it's undefined it's not in the combat tracker and changing it will add it to the combat tracker on next scene swap unintendedly.
			this.options.ct_show = false;
		}
		if(this.options.monster) {
			$("#"+this.options.id+"hideCombatTrackerInput ~ button svg.closedEye").css('display', 'block');
			$("#"+this.options.id+"hideCombatTrackerInput ~ button svg.openEye").css('display', 'none');
		}
		this.place_sync_persist()
		debounceCombatPersist();
	}
	show() {
		this.update_from_page();
		delete this.options.hidden;
		if(this.options.ct_show !== undefined){//this is required as if it's undefined it's not in the combat tracker and changing it will add it to the combat tracker on next scene swap unintendedly.		
			this.options.ct_show = true;
		}
		if(this.options.monster) {
			$("#"+this.options.id+"hideCombatTrackerInput ~ button svg.openEye").css('display', 'block');
			$("#"+this.options.id+"hideCombatTrackerInput ~ button svg.closedEye").css('display', 'none');
		}
		this.place_sync_persist()
		debounceCombatPersist();
	}
	delete(persist=true, removeFromCombatTracker=true) {
		if (!window.DM && this.options.deleteableByPlayers != true) {
			// only allow the DM to delete tokens unless the token specifies deleteableByPlayers == true which is used by AoE tokens and maybe others
			return;
		}
		
		let id = this.options.id;
		let selector = "#tokens div[data-id='" + id + "']";
		$(selector).remove();
	

		delete window.CURRENT_SCENE_DATA.tokens[id];
		delete window.TOKEN_OBJECTS[id];
		delete window.ON_SCREEN_TOKENS[id];
		if($('#portal_config_window').length>0){
			delete  window.portalsInConfig[id];
			open_portal_config();
		}
	
		delete window.ON_SCREEN_TOKENS[id];
		if(removeFromCombatTracker == true){
			if(!is_player_id(this.options.id)){
				delete window.all_token_objects[id];
				if (id in window.JOURNAL.notes) {
					delete window.JOURNAL.notes[id];
					window.JOURNAL.persist();
				}
			}
		}



		
		$("#aura_" + id.replaceAll("/", "")).remove();
		$(`.aura-element-container-clip[id='${id}']`).parent().remove()
		$(`[data-darkness='darkness_${id}']`).remove();
		$(`[data-notatoken='notatoken_${id}']`).remove();
		$(`.boss-hp-bar[data-id='${id}']`).remove();
		if(this.options?.audioChannel?.audioId != undefined){
			window.MIXER.deleteChannel(this.options.audioChannel.audioId)
		}
		if(removeFromCombatTracker == true){
			if(this.options.combatGroupToken && window.DM){
				for(let i in window.all_token_objects){
					if(i == this.options.combatGroupToken)
						continue;
			
					if(window.all_token_objects[i].options.combatGroup == this.options.combatGroupToken){
						delete window.all_token_objects[i].options.combatGroup;
						delete window.all_token_objects[i].options.ct_show;
						ct_remove_token(window.all_token_objects[i], false);
						window.all_token_objects[i].update_and_sync();
					}
				}
			}
			if(this.options.combatGroup && !this.options.combatGroupToken){
				let count = 0;
				for(let i in window.TOKEN_OBJECTS){
					if(window.TOKEN_OBJECTS[i].options.combatGroup == this.options.combatGroup){
						count++;
					}
				}
				if(count == 0){
					window.TOKEN_OBJECTS[this.options.combatGroup].delete();
				}
			}
		}
		if (this.options.darkness || this.options.tokenWall){
			redraw_drawn_light();
		}
		if(removeFromCombatTracker == true){
			ct_remove_token(this, false);
		}
		if (persist == true) {	
			window.MB.sendMessage("custom/myVTT/delete_token",{id, removeFromCombatTracker});
		}
		debounceLightChecks();
		update_pc_token_rows();
	}
	tinyToken() {
		return (Math.round(parseFloat(this.options.gridSquares)*2)/2 < 1) || this.isAoe();
	}
	isPlayerLocked() {
		return !window.DM && ((this.options.restrictPlayerMove && this.options.share_vision != window.myUser && this.options.share_vision != true) || this.options.locked) && !this.isCurrentPlayer() || $("#VTT").hasClass('paused');
	}
	isDMLocked() {
		return window.DM && this.options.locked && !$('#select_locked .ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active');
	}
	isSelectable() {
		if ((!window.DM && this.options.hidden) || this.options.type == 'door' || this.options.combatGroupToken) return false;
		const tokenDiv = this.isLineAoe() ? document.querySelector(`#tokens>div[data-id='${this.options.id}'] [data-img]`) : document.querySelector(`#tokens>div[data-id='${this.options.id}']`);
		if(tokenDiv == undefined){
			console.warn('Token not found on scene', this)
			return false;
		}
		return tokenDiv.style.pointerEvents != "none" && tokenDiv.style.display != "none" && !tokenDiv.classList.contains("ui-draggable-disabled") && !tokenDiv.classList.contains('notVisible');
	}
	rotate(newRotation) {
		if (this.isPlayerLocked()) return; // don't allow rotating if the token is locked
		if (this.isDMLocked()) return; // don't allow rotating if the token is locked		
		this.update_from_page();
		this.options.rotation = newRotation % 360;
		// this is copied from the place() function. Rather than calling place() every time the draggable.drag function executes, 
		// this just rotates locally to help with performance.
		// draggable.stop will call place_sync_persist to finalize the rotation. 
		// If we ever want this to send to all players in real time, simply comment out the rest of this function and call place_sync_persist() instead.
		let scale = this.get_token_scale();
		if(this.options.imageSize === undefined) {
			this.imageSize(1) 
		}

		let imageScale = (this.options.imageSize != undefined) ? this.options.imageSize : 1;

		let selector = "div[data-id='" + this.options.id + "']";
		let tokenElement = $("#tokens").find(selector).add(`[data-notatoken='notatoken_${this.options.id}']`).add(`[data-darkness='darkness_${this.options.id.replaceAll("/", "")}']`);
		tokenElement.css("--token-rotation", newRotation + "deg");
		tokenElement.css("--token-heading", (this.options.imageHeading || 0) + "deg")
		tokenElement.css("--token-scale", imageScale);
		tokenElement.css("--token-flip-x", tokenFlipX(this));		
		tokenElement.find(".token-image").css("transform", imageTransform);
		$(`.aura-element-container-clip[id='${this.options.id}'] .aura-element, .aura-element[data-id='${this.options.id}']`).css('--rotation', newRotation%360 + "deg");
		updateTokenConeClips(this.options);
		if (window.EXPERIMENTAL_SETTINGS.dragLight == true && (this.options.visionAngle < 360 || this.options.lightAngle < 360)){
			throttleLight();
		}

	}
	moveUp()        { this.moveDirection(-1,  0); }
	moveDown()      { this.moveDirection( 1,  0); }
	moveLeft()      { this.moveDirection( 0, -1); }
	moveRight()     { this.moveDirection( 0,  1); }
	moveUpRight()   { this.moveDirection(-1,  1); }
	moveDownRight() { this.moveDirection( 1,  1); }
	moveUpLeft()    { this.moveDirection(-1, -1); }
	moveDownLeft()  { this.moveDirection( 1, -1); }
	// grid move; dy/dx in abstract grid coords units	
	moveDirection(dy,dx) {
		const gridType = window.CURRENT_SCENE_DATA.gridType;
		const grsize = grid_size(false,true);
		let tmpx = parseFloat(this.options.left);
		let tmpy = parseFloat(this.options.top);
		if(gridType == 2 || gridType == 3) {		
			// have to fudge the move a bit for hex grid to maintain consistent movement
			// when a move "lands on" an edge (arbitrarily go either direction)
			// todo: there is some small bug with this mechanism (it's not 100% consistent)
			const halfTokenSize = this.options.size / 2;
			tmpx += (Math.round(tmpx / grsize[0]) % 2 ? 1 : -1) + (halfTokenSize) - dx*5;
			tmpy += (Math.round(tmpy / grsize[1]) % 2 ? 1 : -1) + (halfTokenSize) - dy*5;
			if(this.options.gridSquares % 2 == 0) {
				if (gridType == 2) {
					dx *= Math.abs(dx+dy) % 2 == 0 ? 0.5 : 1;
				} else {
					dy *= Math.abs(dx+dy) % 2 == 0 ? 0.5 : 1;
				}
			}
		} else{
			tmpx += 5; // +5 makes sure it doesn't land on a grid intersection which can prevent tokens from moving or skip squares
			tmpy += 5;
		}
		tmpx += dx * (grsize[0] / ((this.tinyToken() && gridType == 1) ? 2 : 1));
		tmpy += dy * (grsize[1] / ((this.tinyToken() && gridType == 1) ? 2 : 1));
		this.move(tmpy, tmpx)
	}
	flip(newFlip) { //cycles through by default
		if (this.isPlayerLocked()) return; // don't allow rotating if the token is locked
		if (this.isDMLocked()) return; // don't allow rotating if the token is locked		
		if(newFlip == undefined) newFlip = ((this.options.tokenFlip || 0) + 1) % 2;
		this.options.tokenFlip = newFlip;
		this.rotate(this.options.rotation); //re-use side effects of rotation code
	}

	/**
	 * Move token to new position.
	 * @param {String|Number} top position from the top
	 * @param {String|Number} left position from the left
	 * @returns void
	 */
	move(top, left) {
		if (this.isPlayerLocked()) return; // don't allow rotating if the token is locked
		if (this.isDMLocked()) return;
		
		// Save handle params
		top = parseFloat(top);
		left = parseFloat(left);
		
		this.prepareWalkableArea()
		
		let tokenPosition = snap_point_to_grid(left, top,
						       true, this.tinyToken(), this.options.size);
		// Stop movement if new position is outside of the scene
		if (
			top  < this.walkableArea.top - this.options.size    || 
			top  > this.walkableArea.bottom + this.options.size ||
			left < this.walkableArea.left - this.options.size || 
			left > this.walkableArea.right + this.options.size 
		) { return; }
		let halfWidth = parseFloat(this.options.size)/2;
		let inLos = this.isAoe() || window.DM ? true : detectInLos(tokenPosition.x + halfWidth, tokenPosition.y + halfWidth); ;
		
		const self = this;

		if(window.CURRENT_SCENE_DATA.disableSceneVision == 1 || !this.options.auraislight || inLos){

			this.options.top = tokenPosition.y + 'px';
			this.options.left = tokenPosition.x + 'px';
			const selector = "div[data-id='" + this.options.id + "']";
			const old = $("#tokens").find(selector);

			if (old.css("left") != this.options.left || old.css("top") != this.options.top)
				remove_selected_token_bounding_box();

			old.animate({left: this.options.left,top: this.options.top,}, { duration: 0, queue: true, 
				complete: async function() {		 
					const darknessMoved = (self.options.darkness || self.options.tokenWall) ? true : false;
					if (darknessMoved)
						redraw_drawn_light(darknessMoved);

					if (window.EXPERIMENTAL_SETTINGS.dragLight == true)
						throttleLight(darknessMoved);
					else
						longDebounceLightChecks(darknessMoved)
					if (window.CURRENT_SCENE_DATA.disableSceneVision == 1 && !window.DM) {
						check_single_token_visibility(self.options.id);
					}
				}
			});
			if(!this.options.id.includes('exampleToken') && !this.options.combatGroupToken){
				setTokenAuras(old, this.options);
				setTokenLight(old, this.options);
				setTokenBase(old, this.options);
			}
			setTokenBase($(`[data-notatoken='notatoken_${this.options.id}']`), this.options);
			let tokenBorderWidth = (this.options.underDarkness == true) ? (this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps * 2 / window.CURRENT_SCENE_DATA.scale_factor)+"px" : (this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps * 2)+"px";	
			if (this.options.darkness){
				let copyImage = $(`[data-darkness='darkness_${this.options.id}']`);
				copyImage.css({
					left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
					top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
					'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
					'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
					width: `var(--token-width)`,
					height: `var(--token-height)`,
					'max-width': `var(--token-width)`,
					'max-height': `var(--token-height)`,
					'--z-index-diff': old.css('--z-index-diff'),
					'--token-scale': old.css('--token-scale'),
					'--token-rotation': old.css('--token-rotation'),
					'--token-heading': old.css('--token-heading'),
					'--token-flip-x': old.css('--token-flip-x'),
					'--max-width': `var(--underdarkness-max-width)`,
					'--max-height': `var(--underdarkness-max-height)`
				})
				
				redraw_drawn_light();
			}
			if(this.options.tokenStyleSelect == 'definitelyNotAToken' || this.options.underDarkness == true){
				old.toggleClass('underDarkness', true);
				let tokenClone;
				if($(`[data-notatoken='notatoken_${this.options.id}']`).length == 0){
					tokenClone = old.clone();
					tokenClone.css({
						left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
						top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
						'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
						'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
						width: `var(--token-width)`,
						height: `var(--token-height)`,
						'max-width': `var(--token-width)`,
						'max-height': `var(--token-height)`,
						'--z-index-diff': old.css('--z-index-diff'),
						'opacity': this.options.hidden ? '0.5' : '1',
						'--hp-percentage': `${this.hpPercentage}%`,
						"--token-border-width": tokenBorderWidth,
						'border-width': old.find('.token-image').css('border-width'),
	    				"--offsetX": old.css('--offsetX'),
	    				"--offsetY": old.css('--offsetY'),
						"--image-opacity": old.css('--image-opacity'),
						"--view-box": old.css('--view-box'),
						"--image-zoom": old.css('--image-zoom'),
						'--max-width': `var(--underdarkness-max-width)`,
						'--max-height': `var(--underdarkness-max-height)`
					})
			        tokenClone.attr('data-notatoken', `notatoken_${this.options.id}`);
			        tokenClone.children('div:not(.base):not(.token-image):not(.hpvisualbar):not(.dead)').remove();    
			        tokenClone.toggleClass('lockedToken', this.options.locked==true)
					tokenClone.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
					tokenClone.attr('data-name', old.attr('data-name'));
					tokenClone.toggleClass('hasTooltip', $(old).hasClass('hasTooltip'));
			        $('#token_map_items').append(tokenClone);
				}
				else{
					tokenClone = $(`[data-notatoken='notatoken_${this.options.id}']`);
					tokenClone.css({
						left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
						top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
						'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
						'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
						width: `var(--token-width)`,
						height: `var(--token-height)`,
						'max-width': `var(--token-width)`,
						'max-height': `var(--token-height)`,
						'--z-index-diff': old.css('--z-index-diff'),
						'--token-scale': old.css('--token-scale'),
						'--token-rotation': old.css('--token-rotation'),
						'--token-heading': old.css('--token-heading'),						
						'--token-flip-x': old.css('--token-flip-x'),
						'opacity': this.options.hidden ? '0.5' : '1',
						'--hp-percentage': `${this.hpPercentage}%`,
						"--token-border-width": tokenBorderWidth,
						'border-width': old.find('.token-image').css('border-width'),
	    				"--offsetX": old.css('--offsetX'),
	    				"--offsetY": old.css('--offsetY'),
						"--image-opacity": old.css('--image-opacity'),
						"--view-box": old.css('--view-box'),
						"--image-zoom": old.css('--image-zoom'),
						'--max-width': `var(--underdarkness-max-width)`,
						'--max-height': `var(--underdarkness-max-height)`
					})
					tokenClone.children('div:not(.base):not(.token-image):not(.hpvisualbar):not(.dead)').remove()
					tokenClone.toggleClass('lockedToken', this.options.locked==true)
					tokenClone.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
					tokenClone.attr('data-name', old.attr('data-name'));
					tokenClone.toggleClass('hasTooltip', $(old).hasClass('hasTooltip'));
				}
				if (window.ON_SCREEN_TOKENS[this.options.id] == undefined)
					window.ON_SCREEN_TOKENS[this.options.id] = {};
				window.ON_SCREEN_TOKENS[this.options.id].onScreenDarknessToken = tokenClone;

                const copyImage = tokenClone.find('.token-image');

				if(!this.isAoe()){
					const imageSrc = this.options.imgsrc;	
					if(imageSrc.startsWith('above-bucket-not-a-url')){
						const fileSrc = imageSrc.replace('above-bucket-not-a-url', '');
						if (!copyImage.attr('src')?.includes(encodeURI(fileSrc))){
							updateTokenSrc(imageSrc, copyImage, this.options.videoToken)
						}
					}
					else if (copyImage.attr('src') != parse_img(imageSrc)){
						updateTokenSrc(parse_img(imageSrc), copyImage, this.options.videoToken)
					}
				}else{
					copyImage.replaceWith(build_aoe_token_image(this));
				}
			}

		
			this.sync();
		}


	}
	debounceSyncMessage = mydebounce(function(options, forcedSceneId = undefined){				
		window.MB.sendMessage('custom/myVTT/token', options, false, forcedSceneId);
	}, 300);
	sync(forcedSceneId = undefined) {
		const options = $.extend(true, {}, this.options)
		this.debounceSyncMessage(options, forcedSceneId);
	}
	place_sync_persist(animationDuration) {
		this.place(animationDuration);
		this.sync();
	}

	highlight(dontscroll=false) {
		let self = this;
		if (self.doing_highlight)
			return;

		self.doing_highlight = true;
		let selector = "div[data-id='" + this.options.id + "']";
		let old = $(`#tokens ${selector}, #token_map_items ${selector}`);


		let old_op = old.css('opacity');
		if (old.is(":visible") || window.DM) {
			let left = parseInt(this.options.left);
			let top = parseInt(this.options.top);
			if (this.options.scaleCreated) {
				left = (left + 25) * (window.CURRENT_SCENE_DATA.scale_factor / this.options.scaleCreated);
				top = (top + 25) * (window.CURRENT_SCENE_DATA.scale_factor / this.options.scaleCreated);
			}
			let pageX = Math.round(left * window.ZOOM - ($(window).width() / 2));
			let pageY = Math.round(top * window.ZOOM - ($(window).height() / 2));
			
			
			
			if(!dontscroll){
				if($("#hide_rightpanel").hasClass("point-right")) {
   					pageX += (get_sidebar_width() / 2 + 20); // half sidebar + scrollbar offset
   				}
				$("html,body").animate({
					scrollTop: pageY + window.VTTMargin,
					scrollLeft: pageX + window.VTTMargin
				}, 500);
			}


			// double blink
			old.animate({ opacity: 0 }, 250).animate({ opacity: old_op }, 250).animate({ opacity: 0 }, 250).animate({ opacity: old_op }, 250, function() {
				self.doing_highlight = false;
			});
		}
		else {
			self.doing_highlight = false;
		}


	}


	notify(text) {
		let n = $("<div/>");
		n.html(text);
		n.css('position', 'absolute');
		n.css('top', parseInt(this.options.top)); // anything to do with sizeHeight() here?
		n.css('left', parseInt(this.options.left) + (this.sizeWidth() / 2) - 130);
		n.css("z-index", "60");
		n.css("opacity", 0.9)

		$("#tokens").append(n);



		n.animate({
			opacity: 0.3,
			top: parseInt(this.options.top) - 100,
		}, 6000, function() {
			n.remove();
		})

	}

	/**
	 * adds a hidden dead cross to tokens
	 * makes dead cross visible if token has 0 hp
	 * @param token jquery selected div with the class "token"
	 */
	update_dead_cross(token){
		if(this.maxHp > 0) {
			// add a cross if it doesn't exist

			if(token.find(".dead").length === 0) 
				token.prepend(`<div class="dead" hidden></div>`);
			// update cross scale
			const deadCross = token.find('.dead')
			if(token.hasClass('underDarkness')){
				deadCross.hide();
				const underdarknessToken = $(`[data-notatoken][data-id='${token.attr('data-id')}']`);
				const underdarknessDeadCross = underdarknessToken.find('.dead')
				underdarknessDeadCross.attr("style", `transform:scale(${this.get_token_scale()});--size: ${parseInt(this.options.size) / window.CURRENT_SCENE_DATA.scale_factor / 10}px;`)
				// check token death
				if (this.baseHp > 0) {
					underdarknessDeadCross.hide()
				} else {
					underdarknessDeadCross.show()
				}
			}
			else{
				deadCross.attr("style", `transform:scale(${this.get_token_scale()});--size: ${parseInt(this.options.size) / 10}px;`)
				// check token death
				if (this.baseHp > 0) {
					deadCross.hide()
				} else {
					deadCross.show()
				}
			}
		
		}
	}
	
	/**
	 * updates the color of the health aura if enabled
	 * @param token jquery selected div with the class "token"
	 */
	update_health_aura(token, forceBossUpdate=false){
		// set token data to the player if this token is a player token, otherwise just use this tokens data
		if($(`.token[data-id='${this.options.id}']>.hpvisualbar`).length<1){
			let hpvisualbar = $(`<div class='hpvisualbar'></div>`);
			$(`.token[data-id='${this.options.id}']`).append(hpvisualbar);
		}

		const bossHealthBar = this.options.healthauratype == "boss";
		if(this.options.healthauratype == undefined){
			if(this.options.disableaura){
				this.options.healthauratype = "none"
			}
			if(this.options.enablepercenthpbar){
				this.options.healthauratype = "bar"
			}
		}
		else{
			if (this.options.healthauratype == "none" || this.options.healthauratype == "condition-bloodied-50"){
				this.options.disableaura = true;
				this.options.enablepercenthpbar = false;
			} else if(this.options.healthauratype == "bar"){
				this.options.disableaura = true;
				this.options.enablepercenthpbar = true;
			} else if(this.options.healthauratype == "aura"){
				this.options.disableaura = false;
				this.options.enablepercenthpbar = false;
			} else if(this.options.healthauratype == "aura-bloodied-50"){
				this.options.disableaura = false;
				this.options.enablepercenthpbar = false;
			} else if(bossHealthBar){
				this.options.disableaura = true;
				this.options.enablepercenthpbar = false;
			}
		}
		
		token.toggleClass("boss", bossHealthBar);
		
		if (this.maxHp > 0) {
			token.css('--hp-percentage', `${this.hpPercentage}%`);
			token.css('--temp-hp-percentage', `${this.tempHpPercentage}%`);
			token.css('--total-percentage', `${this.tempHpPercentage + this.hpPercentage}%`)
		}
		if(bossHealthBar && !this.options.hidden){
			
			const body = $(`body`);
			const visibleSidebarWidth = is_sidebar_visible() ? get_sidebar_width() : 0;
			let hpBar = $(`.boss-hp-bar[data-id='${this.options.id}']`);
			if (hpBar.length < 1) {
				hpBar = $(`
					<div class='boss-hp-bar' style="--sidebar-width: ${visibleSidebarWidth}px;" data-id='${this.options.id}'>
						<div class="hp-bar-track">
							<div class="hp-base">
								<div class="hp-temp-layer1"></div>
							</div>
							<div class="hp-temp-layer2"></div>
						</div>
						<span class="token-name"></span>
						<span class="token-hp"></span>
					</div>
				`);
				
				const positionAdjust = body.find('.boss-hp-bar').length * 60;
				hpBar.css('--bottom-adjust', `${positionAdjust}px`);
				body.append(hpBar);
			}
			const tokenName = `${this.options.revealname || window.DM ? this.options.name : ""}`;
			const tokenHpText = `${window.DM || this.options.player_owned ? `${this.baseHp}${this.tempHp > 0 ? ` (+${this.tempHp})` : ""} / ${this.maxHp}` : ""}`;
			hpBar.find('.token-name').text(tokenName);
			hpBar.find('.token-hp').text(tokenHpText);
						
			const animateBossHealthBar = () => {		
				const hpBase = hpBar.find('.hp-base');
				const hpTemp1 = hpBar.find('.hp-temp-layer1');
				const hpTemp2 = hpBar.find('.hp-temp-layer2');

				const newHpPct = Math.min(100, Math.max(0, Math.round(this.hpPercentage)));
				const rawTotal = Math.round(this.hpPercentage + this.tempHpPercentage);
				const temp1RawPct = Math.min(100 - newHpPct, Math.round(this.tempHpPercentage));
				const newTemp1Pct = newHpPct > 0 ? Math.round((temp1RawPct / newHpPct) * 100) : 0;
				const newTemp2Pct = Math.max(0, rawTotal - 100);


				const oldHpPct = Math.round(parseFloat(hpBase.css('--hp-percentage'))) || 0;
				const oldTemp1Pct = Math.round(parseFloat(hpTemp1.css('--temp-hp1-percentage'))) || 0;
				const oldTemp2Pct = Math.round(parseFloat(hpTemp2.css('--temp-hp2-percentage'))) || 0;


				const oldTemp1Raw = Math.round((oldTemp1Pct / 100) * oldHpPct);


				const startHp = oldHpPct;
				const startTemp1Raw = oldTemp1Raw;
				const startTemp2 = oldTemp2Pct;

				const targetHp = newHpPct;
				const targetTemp1Raw = temp1RawPct;
				const targetTemp2 = newTemp2Pct;


				const distHp = Math.abs(targetHp - startHp);
				const distTemp1 = Math.abs(targetTemp1Raw - startTemp1Raw);
				const distTemp2 = Math.abs(targetTemp2 - startTemp2);
				const totalDist = distHp + distTemp1 + distTemp2;

				if (!forceBossUpdate && totalDist == 0) return;

				const MAX_BUDGET = 5.5; 
				const MIN_BUDGET = 3.0; 

				let duration = 0;
				if (totalDist < 5) {
					duration = Math.max(0.8, (totalDist / 100) * MAX_BUDGET * 2.5);
				} else {
					duration = Math.max(MIN_BUDGET, (totalDist / 100) * MAX_BUDGET);
				}
				function easeBossCinematic(x) {
					return 1 - Math.pow(1 - x, 4); 
				}

				if (this.bossAnimation) cancelAnimationFrame(this.bossAnimation);

				function setBorderTip(currentHp, currentTemp1, currentTemp2) {
					hpBase.css('border-right-color', 'transparent');
					hpTemp1.css('border-right-color', 'transparent');
					hpTemp2.css('border-right-color', 'transparent');

					if (currentTemp2 > 0) {
						hpTemp2.css('border-right-color', '#ffffff');
					} else if (currentTemp1 > 0) {
						hpTemp1.css('border-right-color', '#ffffff');
					} else if (currentHp > 0) {
						hpBase.css('border-right-color', '#ffffff');
					}
				}

				const startTime = performance.now();
				const durationMs = duration * 1000;
				const isDamage = (startHp + startTemp1Raw + startTemp2) > (targetHp + targetTemp1Raw + targetTemp2);
				const self = this;
				function animateStep(currentTime) {
					const elapsed = currentTime - startTime;
					const progress = Math.min(1, elapsed / durationMs);
					
					const easedProgress = easeBossCinematic(progress);		
					const currentDistanceTraveled = totalDist * easedProgress;

					let currentHp = startHp;
					let currentTemp1Raw = startTemp1Raw;
					let currentTemp2 = startTemp2;

					if (isDamage) {
						let remainingDist = currentDistanceTraveled;

						const drainTemp2 = Math.min(remainingDist, distTemp2);
						currentTemp2 = startTemp2 - drainTemp2;
						remainingDist -= drainTemp2;

						if (remainingDist > 0) {
							const drainTemp1 = Math.min(remainingDist, distTemp1);
							currentTemp1Raw = startTemp1Raw - drainTemp1;
							remainingDist -= drainTemp1;
						}
						if (remainingDist > 0) {
							const drainHp = Math.min(remainingDist, distHp);
							currentHp = startHp - drainHp;
						}
					} else {
						let remainingDist = currentDistanceTraveled;

						const fillHp = Math.min(remainingDist, distHp);
						currentHp = startHp + fillHp;
						remainingDist -= fillHp;

						if (remainingDist > 0) {
							const fillTemp1 = Math.min(remainingDist, distTemp1);
							currentTemp1Raw = startTemp1Raw + fillTemp1;
							remainingDist -= fillTemp1;
						}
						if (remainingDist > 0) {
							const fillTemp2 = Math.min(remainingDist, distTemp2);
							currentTemp2 = startTemp2 + fillTemp2;
						}
					}

					const currentTemp1Pct = currentHp > 0 ? (currentTemp1Raw / currentHp) * 100 : 0;

					hpBase.css({
						'transition': 'none',
						'--hp-percentage': `${currentHp.toFixed(2)}%`
					});
					hpTemp1.css({
						'transition': 'none',
						'--temp-hp1-percentage': `${currentTemp1Pct.toFixed(2)}%`
					});
					hpTemp2.css({
						'transition': 'none',
						'--temp-hp2-percentage': `${currentTemp2.toFixed(2)}%`
					});

					setBorderTip(currentHp, currentTemp1Pct, currentTemp2);
					if (progress < 1) {
						self.bossAnimation = requestAnimationFrame(animateStep);
					}
				}

				self.bossAnimation = requestAnimationFrame(animateStep);
			}
			animateBossHealthBar();
		}else{
			if (this.bossAnimation) {
				cancelAnimationFrame(this.bossAnimation);
				this.bossAnimation = null;
			}
			$(`.boss-hp-bar[data-id='${this.options.id}']`).remove();
		}
		const tokenHpAuraColor = token_health_aura(this.hpPercentage, this.options.healthauratype);
		let paddingX = 0;
		let paddingY = 0;
		const paddingBaseX = !token.is('.example-token, [data-id^="exampleToken"]') ? window.CURRENT_SCENE_DATA.hpps : token.width();
		const paddingBaseY = !token.is('.example-token, [data-id^="exampleToken"]') ? window.CURRENT_SCENE_DATA.vpps : token.height();
		if(this.options.tokenStyleSelect == "undefined")// I believe this only happens in the sidepanel
			delete this.options.tokenStyleSelect;
			
		const tokenStyle = this.options.tokenStyleSelect ?? "circle";

		if(this.options.disableaura || !this.hp || !this.maxHp) {
			token.css('--token-hp-aura-color', 'transparent');
			token.css('--token-temp-hp', "transparent");
		} 
		else {
			if(tokenStyle === "circle" || tokenStyle === "square"){
				paddingX += paddingBaseX/10;
				paddingY += paddingBaseY/10;
			}
			token.css('--token-hp-aura-color', tokenHpAuraColor);
			if(this.tempHp) {
				token.css('--token-temp-hp', "#4444ff");
			}
			else {
				token.css('--token-temp-hp', "transparent");
			}
		}
		if(this.options.disableborder) {
			token.css('--token-border-color', 'transparent');
		} 
		else {
			if(tokenStyle === "circle" || tokenStyle === "square"){
				paddingX += Math.min(1, paddingBaseX/40);
				paddingY += Math.min(1, paddingBaseY/40);
			}
			token.css('--token-border-color', this.options.color);
			$("#combat_area tr[data-target='" + this.options.id + "'] img[class*='Avatar']").css("border-color", this.options.color);
		}
		if(!this.options.enablepercenthpbar){
			token.css('--token-hpbar-display', 'none');
		}
		else {
			if(tokenStyle === "circle" || tokenStyle === "square"){
				paddingX += paddingBaseX/10;
				paddingY += paddingBaseY/10;
			}
			token.css('--token-hpbar-aura-color', tokenHpAuraColor);
			if(this.tempHp) {
				token.css('--token-temp-hpbar', "#4444ffbd");
			}
			else {
				token.css('--token-temp-hpbar', "transparent");
			}
			token.css('--token-hpbar-display', 'block');
		}
		//round  to even number for positioning purposes since css border and aura are centered on the edge of the token, this helps prevent subpixel rendering issues that can cause blurriness and inconsistent border/aura widths	
		paddingX = 2 * Math.round(paddingX / 2);
		paddingY = 2 * Math.round(paddingY / 2);
		token.attr("data-border-color", this.options.color);
		if(!this.options.legacyaspectratio) {
			if($(`div.token[data-id='${this.options.id}'] .token-image`)[0] !== undefined){
				let imageWidth = $(`div.token[data-id='${this.options.id}'] .token-image`)[0].naturalWidth;
				let imageHeight = $(`div.token[data-id='${this.options.id}'] .token-image`)[0].naturalHeight;
				if(imageWidth != 0 && imageHeight != 0){

					if( imageWidth == imageHeight ){
						token.children('.token-image').css("--min-width", `calc(100% - ${paddingX}px)`);
						token.children('.token-image').css("--min-height", `calc(100% - ${paddingY}px)`);
					}
					else if(imageWidth > imageHeight) {
						token.children('.token-image').css("--min-width", `calc(100% - ${paddingX}px)`);
						token.children('.token-image').css("min-height", '');
					}
					else {
						token.children('.token-image').css("--min-height", `calc(100% - ${paddingY}px)`);
						token.children('.token-image').css("--min-width", '');
					}
									
				}
			}
		}
		else {
			token.children('.token-image').css("--min-width", "");
			token.children('.token-image').css("--min-height", "");
		}
		
		token.children('.token-image').css({		
		    '--max-width': `calc(100% - ${paddingX}px)`,
			'--max-height': `calc(100% - ${paddingY}px)`,
			'--underdarkness-max-width': `calc(calc(100% - calc(${paddingX}px / var(--scene-scale, 1))) * var(--scene-scale, 1))`,
			'--underdarkness-max-height': `calc(calc(100% - calc(${paddingY}px / var(--scene-scale, 1))) * var(--scene-scale, 1))`
		});

		let underdarknessToken = $(`[data-notatoken][data-id='${this.options.id}']`)
		underdarknessToken.css({
			'--token-hpbar-display': token.css('--token-hpbar-display'),
			'--token-temp-hpbar': token.css('--token-temp-hpbar'),
			'--token-hpbar-aura-color': token.css('--token-hpbar-aura-color'), 
			'--token-border-color': token.css('--token-border-color'), 
			'--token-hp-aura-color': token.css('--token-hp-aura-color'),
			'--hp-percentage': token.css('--hp-percentage'),
			'--temp-hp-percentage': token.css('--temp-hp-percentage'),
			'--token-temp-hp': token.css('--token-temp-hp'),
		})
		underdarknessToken.children('.token-image').css({
			'--min-width': token.children('.token-image').css("--min-width"),
			'--min-height': token.children('.token-image').css("--min-height"),
			'--max-width': `var(--underdarkness-max-width)`,
			'--max-height': `var(--underdarkness-max-height)`,
		})
	}

	update_condition_timers(){
		

		function setDurationBadgeText(token, condition){
			if(condition.duration == undefined)
				return;
			const conditionName = (typeof condition === "string" ? condition : condition?.name) || "";
			const isExhaustion = conditionName.startsWith("Exhaustion");
			const conditionSymbolName = isExhaustion ? 'exhaustion' : conditionName.toLowerCase();
			const durationBadge = $(`.token[data-id='${token.options.id}']  .duration-badge[class*='${conditionSymbolName}']`);
			durationBadge.toggleClass('expired', condition.duration<1)
			durationBadge.find('span').text(condition.duration);
		}

		for(let i=0; i<this.options.conditions.length; i++){
			const condition = this.options.conditions[i]
			setDurationBadgeText(this, condition);
		}	
		for(let i=0; i<this.options.custom_conditions.length; i++){
			const condition = this.options.custom_conditions[i];
			setDurationBadgeText(this, condition);
		}
	}


	update_age(){
		const age = $(`.token[data-id='${this.options.id}'] div.age`);
		if(this.options.maxAge == undefined || this.options.maxAge === false){
			age.remove();
			return;
		}
		age.find('svg circle').attr('fill', parseInt(this.options.age) > 0   ? '#FFFFFF' : "#ff0000");
		age.find('text').text(this.options.age);
	}

	/**
	 * returns different scales of the token based on options such as aura disabled
	 * @returns scale of token
	 */
	get_token_scale(){
		if (this.maxHp <= 0 || (this.options.disableaura && !this.options.enablepercenthpbar)) {
			return 1;
		}
		return (((this.options.size - 15) * 100) / this.options.size) / 100;
	}

	update_from_page() {
		let selector = "div[data-id='" + this.options.id + "']";
		let old = $("#tokens").find(selector);

		this.options.left = old.css("left");
		this.options.top = old.css("top");
		this.options.scaleCreated = window.CURRENT_SCENE_DATA.scale_factor;

		this.update_dead_cross(old);
		this.update_health_aura(old);

		const hpbar = old.find(".hpbar");
		hpbar.css({
			"--base-hp": this.baseHp ?? 0,
			"--temp-hp": this.tempHp ?? 0
		});

		this.update_condition_timers();
		this.update_age();
		toggle_player_selectable(this, old)
	}


	update_and_sync(e) {
		self = this;
		self.update_from_page();
		
		self.sync();//create deep copy so we don't send data when tokens are updated too quickly

		/* UPDATE COMBAT TRACKER */
		self.update_combat_tracker()
		/* UPDATE QUICK ROLL MENU */
		self.update_quick_roll()
	}
	update_combat_tracker(){
		/* UPDATE COMBAT TRACKER */
		$("#combat_tracker_inside tr[data-target='" + this.options.id + "'] .hp").val(this.hp);
		$("#combat_tracker_inside tr[data-target='" + this.options.id + "'] .max_hp").val(this.maxHp);


		if((!window.DM && this.options.hidestat == true && !this.isCurrentPlayer()) || (!this.isPlayer() && !window.DM && !this.options.player_owned)) {
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "'] .hp").css('visibility', 'hidden');
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "'] .max_hp").css('visibility', 'hidden');
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "']>td:nth-of-type(4)>div").css('visibility', 'hidden');
		}	
		else {
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "'] .hp").css('visibility', 'visible');
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "'] .max_hp").css('visibility', 'visible');
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "']>td:nth-of-type(4)>div").css('visibility', 'visible');
		}
		if($("#combat_tracker_inside tr[data-target='" + this.options.id + "'] input.hp").val() === '0'){
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "']").toggleClass("ct_dead", true);
		}
		else{
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "']").toggleClass("ct_dead", false);
		}
		
		if (this.options.hidden == false || typeof this.options.hidden == 'undefined'){
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "']").find('.Avatar_AvatarPortrait__2dP8u').css('opacity','1.0');
		}
		else {
			$("#combat_tracker_inside tr[data-target='" + this.options.id + "']").find('.Avatar_AvatarPortrait__2dP8u').css('opacity','0.5');
		}
		//this.options.ct_show = $("#combat_tracker_inside tr[data-target='" + this.options.id + "']").find('input').checked;
		ct_update_popout(true);
	}
	update_quick_roll(){
		/* UPDATE QUICK ROLL */

		if ($("#qrm_dialog")){
			$("#quick_roll_area tr[data-target='" + this.options.id + "'] td #qrm_hp").val(this.hp);
			$("#quick_roll_area tr[data-target='" + this.options.id + "'] td #qrm_maxhp").val(this.maxHp);
			
			if($("#quick_roll_area tr[data-target='" + this.options.id + "'] .qrm_hp").val() === '0'){
				$("#quick_roll_area tr[data-target='" + this.options.id + "']").toggleClass("ct_dead", true);
			}
			else{
				$("#quick_roll_area tr[data-target='" + this.options.id + "']").toggleClass("ct_dead", false);
			}
		}	
		qrm_update_popout();
	}

	build_hp() {
		let self = this;
		let bar_height = this.sizeHeight() * 0.2;


		bar_height = Math.ceil(bar_height);
		let hpbar = $("<div class='hpbar'/>");
		hpbar.css("position", 'absolute');
		hpbar.css('height', bar_height);
		hpbar.css('top', Math.floor(this.sizeHeight() - bar_height));

		hpbar.toggleClass('medium-or-smaller', false);
		hpbar.toggleClass('tiny-or-smaller', false);
		
		let tokenWidth = this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps;
		if(tokenWidth >= 10)
			hpbar.toggleClass('greater-than-10-wide', true);
		if(tokenWidth < 2 && tokenWidth >= 1)
			hpbar.toggleClass('medium', true);
		if(tokenWidth < 1)
			hpbar.toggleClass('smaller-than-medium', true);
		

		let fs = Math.floor(bar_height / 1.2) + "px";

		hpbar.css("--font-size",fs);

		let input_width = Math.floor(this.sizeWidth() * 0.3);

		let hp_input = $("<input class='hp'>").css('width', input_width)
		hp_input.val(this.hp);

		let maxhp_input = $("<input class='max_hp'>").css('width', input_width);
		maxhp_input.val(this.maxHp);

		if (this.options.disableaura){
			this.tempHp && this.tempHp > 0 ?
				hpbar.css('background', '#77a2ff')
				: hpbar.css('background', '');
		}

		let divider = $("<div>/</>");


		hpbar.append(hp_input);
		hpbar.append(divider);
		hpbar.append(maxhp_input);
		if (!this.isPlayer()) {
			const debounceTriggerEvent = mydebounce((input) => {
				input.trigger('change');
			}, 1500)
			hp_input.on('wheel', function(e) {
				const input = $(this);
				if(!input.is(':focus'))
					return;
				e.preventDefault();
				const delta = e.originalEvent.deltaY < 0 ? 1 : -1;
				const current = parseInt(input.val()) || 0;
				input.val(Math.max(0, current + delta));
				debounceTriggerEvent(input);
			});
			maxhp_input.on('wheel', function(e) {
				const input = $(this);
				if(!input.is(':focus'))
					return;
				e.preventDefault();
				const delta = e.originalEvent.deltaY < 0 ? 1 : -1;
				const current = parseInt(input.val()) || 0;
				input.val(Math.max(1, current + delta));
				debounceTriggerEvent(input);
			});
			hp_input.change(function(e) {
				let tokenID = self.options.id;
				let value = $(this).val().trim();	

				value = calculate_hp(value, self.hp);
				if (value === undefined)
					return;
				
				
				if(window.all_token_objects[tokenID] != undefined){
					window.all_token_objects[tokenID].totalHp = value;
				}			
				if(window.TOKEN_OBJECTS[tokenID] != undefined){		
					self.totalHp = value;
					$(this).val(self.hp);
					self.place();
				}
				
				self.update_combat_tracker()
				self.update_quick_roll();
				self.sync();
			});
			hp_input.on('mouseup', function(e) {
				e.preventDefault();
				e.stopPropagation();
				$(e.target).select();
			});
			maxhp_input.change(function(e) {
				let tokenID = self.options.id;
				let value = $(this).val().trim();
		
				value = calculate_hp(value, self.maxHp);
				if (value === undefined)
					return;
				$(this).val(value);

				if(window.all_token_objects[tokenID] != undefined){
					window.all_token_objects[tokenID].maxHp = value;
				}
				if(window.TOKEN_OBJECTS[tokenID] != undefined){		
					self.maxHp = value;
					self.place();
				}
				self.update_combat_tracker()
				self.update_quick_roll();
				self.sync();
			});
			maxhp_input.on('mouseup', function(e) {
				e.preventDefault();
				e.stopPropagation();
				$(e.target).select();
			});
		}
		else {
			hpbar.off('click.message').on('click.message', 'input' ,function(){
				showTempMessage('Player HP must be adjusted on the character sheet.')
			})
			hp_input.keydown(function(e) { if (e.keyCode == '13') e.preventDefault(); }); // DISABLE WITHOUT MAKING IT LOOK UGLY
			maxhp_input.keydown(function(e) { if (e.keyCode == '13') e.preventDefault(); });
		}

		if(this.options.hidehpbar) {
			hpbar.toggleClass("hponhover", true);
		}
		else {
			hpbar.toggleClass("hponhover", false)
		}

		return hpbar;
	}

	build_ac() {
		let bar_height = this.sizeHeight() * 0.2;
		bar_height = Math.ceil(bar_height);
		let acValue = this.ac;
		let ac = $("<div class='ac'/>");
		ac.css("position", "absolute");
		ac.css('right', "-1px");
		ac.css('width', bar_height + "px");
		ac.css('height', bar_height + "px");
		ac.css('bottom', '0px');
		ac.append(
			$(`
			<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" id="ac_shield" x="0px" y="0px" viewBox="6.991001129150391 0 45.999996185302734 59.981998443603516" xml:space="preserve" height="${bar_height}px" width="${bar_height}px">
				<g xmlns="http://www.w3.org/2000/svg" transform="translate(6 0)">
					<path d="M51.991,7.982c-14.628,0-21.169-7.566-21.232-7.64c-0.38-0.456-1.156-0.456-1.536,0c-0.064,0.076-6.537,7.64-21.232,7.64   c-0.552,0-1,0.448-1,1v19.085c0,10.433,4.69,20.348,12.546,26.521c3.167,2.489,6.588,4.29,10.169,5.352   c0.093,0.028,0.189,0.042,0.285,0.042s0.191-0.014,0.285-0.042c3.581-1.063,7.002-2.863,10.169-5.352   c7.856-6.174,12.546-16.088,12.546-26.521V8.982C52.991,8.43,52.544,7.982,51.991,7.982z "></path>
					<path d="M50.991,28.067   c0,9.824-4.404,19.151-11.782,24.949c-2.883,2.266-5.983,3.92-9.218,4.921c-3.235-1-6.335-2.655-9.218-4.921   C13.395,47.219,8.991,37.891,8.991,28.067V9.971c12.242-0.272,18.865-5.497,21-7.545c2.135,2.049,8.758,7.273,21,7.545V28.067z" style="fill:white;"></path>
					<text style="font-size:34px;color:#000;" transform="translate(${acValue> 9 ? 9 : 20},40)">${acValue}</text>
				</g>
			</svg>

			`)
		);
		return ac;
	}

	build_elev() {
		let bar_height = Math.max(16, Math.floor(this.sizeHeight() * 0.2)); // no less than 16px
		let elev = $("<div class='elev'/>");
		let bar_width = Math.floor(this.sizeWidth() * 0.2);
		elev.css("position", "absolute");
		elev.css('right', bar_width * 4.35 + "px");
		elev.css('width', bar_height + "px");
		elev.css('height', bar_height + "px");
		elev.css('bottom', '3px');
		elev.css('color', 'white');
		if (parseFloat(this.options.elev) > 0) {
			elev.append(
			$(`
			<svg xmlns:svg="http://www.w3.org/2000/svg" xmlns="http://www.w3.org/2000/svg"width="${bar_height + 11}px" height="${bar_height + 11}px" viewBox="0 0 12 12" version="1.1" id="svg9" sodipodi:docname="Cloud_(fixed_width).svg" inkscape:version="0.92.5 (2060ec1f9f, 2020-04-08)">
			  <defs id="defs13"/>
			  <sodipodi:namedview pagecolor="#ffffff" bordercolor="#666666" borderopacity="1" objecttolerance="10" gridtolerance="10" guidetolerance="10" inkscape:pageopacity="0" inkscape:pageshadow="2" inkscape:window-width="1920" inkscape:window-height="1009" id="namedview11" showgrid="false" inkscape:zoom="41.7193" inkscape:cx="3.7543605" inkscape:cy="7.3293954" inkscape:window-x="0" inkscape:window-y="0" inkscape:window-maximized="1" inkscape:current-layer="svg9"/>
			  <path style="opacity:1;fill:#fffd;fill-opacity:1;stroke:#020000;stroke-width:0.60000002;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:10;stroke-dasharray:none;stroke-opacity:1;paint-order:stroke fill markers" d="M 6.9014354,2.6799347 C 6.0612858,2.6944777 5.3005052,3.1744944 4.9326856,3.9221221 l -0.0044,0.00879 C 4.8347246,3.9105641 4.7397197,3.8973421 4.6441114,3.8913601 3.6580232,3.8369761 2.7983013,4.5487128 2.6782913,5.5188014 l -0.02637,0.010254 c -0.815669,-0.082231 -1.547762,0.4967997 -1.646485,1.3022461 -0.09854,0.8060438 0.473532,1.541652 1.286133,1.6538085 0.101483,0.013222 0.255109,0.013942 0.255109,0.013942 L 8.984441,8.49975 V 8.49682 C 9.9364542,8.478592 10.726709,7.763601 10.830143,6.8269035 10.941123,5.8069376 10.202664,4.8882705 9.173405,4.7658721 H 9.165985 C 9.12106,3.9596309 8.6352575,3.2418777 7.898991,2.8938019 7.5876151,2.7472589 7.2461776,2.6740579 6.9014324,2.6799347 Z" id="path905-36" inkscape:connector-curvature="0" sodipodi:nodetypes="cccccccccccccccc"/>
			<text x='6px' y='8px' style="font-weight: bold;font-size: 5px;stroke: #000;stroke-width: 8%;paint-order: stroke;stroke-linejoin: round;fill: #fff;text-anchor: middle;">${this.options.elev}</text>
			
			</svg>
						`));
		} else if (parseFloat(this.options.elev) < 0) {
			elev.append(
			$(`
			<svg xmlns:svg="http://www.w3.org/2000/svg" xmlns="http://www.w3.org/2000/svg"width="${bar_height + 11}px" height="${bar_height + 11}px" viewBox="0 0 12 12" version="1.1" id="svg9" sodipodi:docname="Cloud_(fixed_width).svg" inkscape:version="0.92.5 (2060ec1f9f, 2020-04-08)">
			  <defs id="defs13"/>
			  <sodipodi:namedview pagecolor="#ffffff" bordercolor="#666666" borderopacity="1" objecttolerance="10" gridtolerance="10" guidetolerance="10" inkscape:pageopacity="0" inkscape:pageshadow="2" inkscape:window-width="1920" inkscape:window-height="1009" id="namedview11" showgrid="false" inkscape:zoom="41.7193" inkscape:cx="3.7543605" inkscape:cy="7.3293954" inkscape:window-x="0" inkscape:window-y="0" inkscape:window-maximized="1" inkscape:current-layer="svg9"/>
			  <path style="opacity:1;fill:#fffd;fill-opacity:1;stroke:#020000;stroke-width:0.60000002;stroke-linecap:round;stroke-linejoin:round;stroke-miterlimit:10;stroke-dasharray:none;stroke-opacity:1;paint-order:stroke fill markers" d="M 6.9014354,2.6799347 C 6.0612858,2.6944777 5.3005052,3.1744944 4.9326856,3.9221221 l -0.0044,0.00879 C 4.8347246,3.9105641 4.7397197,3.8973421 4.6441114,3.8913601 3.6580232,3.8369761 2.7983013,4.5487128 2.6782913,5.5188014 l -0.02637,0.010254 c -0.815669,-0.082231 -1.547762,0.4967997 -1.646485,1.3022461 -0.09854,0.8060438 0.473532,1.541652 1.286133,1.6538085 0.101483,0.013222 0.255109,0.013942 0.255109,0.013942 L 8.984441,8.49975 V 8.49682 C 9.9364542,8.478592 10.726709,7.763601 10.830143,6.8269035 10.941123,5.8069376 10.202664,4.8882705 9.173405,4.7658721 H 9.165985 C 9.12106,3.9596309 8.6352575,3.2418777 7.898991,2.8938019 7.5876151,2.7472589 7.2461776,2.6740579 6.9014324,2.6799347 Z" id="path905-36" inkscape:connector-curvature="0" sodipodi:nodetypes="cccccccccccccccc"/>
			<text x='6px' y='8px' style="font-weight: bold;font-size: 5px;stroke: #000;stroke-width: 8%;paint-order: stroke;stroke-linejoin: round;fill: #fff;text-anchor: middle;">${this.options.elev}</text>
			
			</svg>
			`)
		);}
		return elev;
	}

	build_age() {
		if(this.options.maxAge === false || this.options.maxAge == undefined )
			return '';
		let bar_height = Math.max(16, Math.floor(this.sizeHeight() * 0.2)); // no less than 16px
		let age = $("<div class='age'/>");
		let bar_width = Math.floor(this.sizeWidth() * 0.2);
		age.css("position", "absolute");
		age.css('right', bar_width * 4.35 + "px");
		age.css('width', bar_height + "px");
		age.css('height', bar_height + "px");
		age.css('bottom', '22px');
		age.css('color', 'white');
		
		if(this.options.age == undefined){
			this.options.age = this.options.maxAge != 'custom' ? this.options.maxAge : '0';
		}
		let fillColor = (parseInt(this.options.age) > 0) ? "#ffffff" : "#ff0000";
		age.append(
			$(`
<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" fill="#000000"><g id="SVGRepo_bgCarrier" stroke-width="0"></g><g id="SVGRepo_tracerCarrier" stroke-linecap="round" stroke-linejoin="round"></g><g id="SVGRepo_iconCarrier"> <title>i</title> <g id="Complete"> <g id="stopwatch"> <g> <circle id="Circle-2" data-name="Circle" cx="12" cy="14.5" r="7.9" fill="${fillColor}" stroke="#000000" stroke-linecap="round" stroke-linejoin="round" stroke-width="1"></circle> <polyline points="12 5.5 12 1.5 9 1.5 15 1.5" fill="none" stroke="#000000" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></polyline> </g> </g> </g> </g>
		<text x='12px' y='19px' style="font-weight: bold;font-size: 10px;stroke: #000;stroke-width: 8%;paint-order: stroke;stroke-linejoin: round;fill: #fff;text-anchor: middle;">${this.options.age}</text>
		
		</svg>
			`));
		
		return age;
	}
	/**
	 * hides or shows stats based on this.options
	 * @param token jquery selected div with the class "token"
	 */
	toggle_stats(token){
		let showthem=false;

		if(this.options.disablestat){ // if disable-stat.. noone should see HP/AC.. this is for non character tokens
			showthem=false;
		}
		else if(window.DM){ // in all the other cases.. the DM should always see HP/AC
			showthem=true;
		}
		else if((this.options.player_owned && !this.isPlayer()) || this.isCurrentPlayer()){ // if it's player_owned.. always showthem
			showthem=true;
		}
		else if(this.isPlayer() && (!this.options.hidestat)){
			showthem=true;
		}


		if(showthem){
			if (!this.maxHp && !this.hp && !this.options.hitPointInfo?.current && !this.options.hitPointInfo?.maximum) { // even if we are supposed to show them, only show them if they have something to show.
				token.find(".hpbar").css("visibility", "hidden");
			} else {
				token.find(".hpbar").css("visibility", "visible");
				token.find(".hpbar").css("--base-hp", this.baseHp);
				if(this.tempHp >= 0){
					token.find(".hpbar").css("--temp-hp", this.tempHp);
				}
			}
			if (!this.ac) { // even if we are supposed to show it, only show them if they have something to show.
				token.find(".ac").hide();
			} else {
				token.find(".ac").show();
			}
			if (!this.options.elev) { // even if we are supposed to show it, only show them if they have something to show.
				token.find(".elev").hide();
			} else {
				token.find(".elev").show();
			}
			if (!this.options.age) { // even if we are supposed to show it, only show them if they have something to show.
				token.find(".age").hide();
			} else {
				token.find(".age").show();
			}
		}
		else{
			token.find(".hpbar").css("visibility", "hidden");
			token.find(".ac").hide();
		}
	}

	update_opacity(html = undefined, animated = false) {
		let tok;
		if (html) {
			tok = html;
		} else {
			tok = $(`#tokens div[data-id="${this.options.id}"]`);
		}

		if (!tok || !window.TOKEN_OBJECTS[this.options.id]) {
			noisy_log(2, "update_opacity failed to find an html element or token objects on the scene", this);
			return;
		}
		let fogContext = $('#fog_overlay')[0].getContext('2d');

		if (this.options.hidden || is_token_under_fog(this.options.id, fogContext)) {
			if (window.DM) {
				if (animated) {
					tok.animate({ opacity: 0.5 }, { duration: 500, queue: false });

				} else {
					tok.css("opacity", 0.5); // DM SEE HIDDEN TOKENS AS OPACITY 0.5
				}
				$(`#token_map_items [data-id='${this.options.id}']`).css("opacity", 0.5); 
			} else {
				tok.toggleClass('notVisible', true);
			}
		} else {
			if (animated) {
				tok.animate({ opacity: 1 }, { duration: 500, queue: false });
			} else {
				tok.css("opacity", 1); // DM SEE HIDDEN TOKENS AS OPACITY 0.5
			}
			$(`#token_map_items [data-id='${this.options.id}']`).css("opacity", 1); 
		}
	}

	/**
	 * Adds stats hp/ac/elev when token doesn't have them, or rebuilds them if it does
	 * @param token jquery selected div with the class "token"
	 */
	build_stats(token){
		if (!token.has(".hpbar").length > 0  && !token.has(".ac").length > 0 && !token.has(".elev").length > 0){
			token.append(this.build_hp());
			token.append(this.build_ac());
			token.append(this.build_elev());
						
		}
		else{
			token.find(".hpbar").replaceWith(this.build_hp());
			token.find(".ac").replaceWith(this.build_ac());
			token.find(".elev").replaceWith(this.build_elev());
					
		}
		if(!token.has(".age").length > 0){
			token.append(this.build_age());
		}
		else{
			token.find(".age").replaceWith(this.build_age());	
		}
		if(window.DM){
			$(`#combat_area tr[data-target='${this.options.id}'] .ac svg text`).text(this.ac);
			ct_update_popout(true);
		}
	}

	
	build_conditions(parent, singleRow = false) {
		if(this.options.combatGroupToken)
			return [];
		
		function badge_condition(condition, conditionContainer, conditionSymbolName) {
			if(!isNaN(parseInt(condition.duration))) {
				let expired = (parseInt(condition.duration) <= 0) ? "expired" : "";
				let durationBadge = $(`<div class='duration-badge ${expired} ${conditionSymbolName}'><span>${condition.duration}</span></div>`);
				conditionContainer.append(durationBadge);
			}
		}

		let self=this;
		let bar_width = Math.floor(this.sizeWidth() * 0.2);
		const cond = $("<div class='conditions' style='padding:0;margin:0'/>");
		const moreCond = $(`<div class='conditions' style='left:${bar_width}px;'/>`);
		cond.css('left', "0");

		const symbolSize = bar_width >= 22 ? bar_width : (this.sizeWidth() / 4);

		moreCond.css('left', this.sizeWidth() - symbolSize);
		[cond, moreCond].forEach(cond_bar => {
			cond_bar.width(symbolSize);
			cond_bar.height(this.sizeHeight() - bar_width);
		})
		if (this.isPlayer() && (this.options.inspiration || find_pc_by_player_id(this.options.id, false)?.inspiration)){
			if (!this.hasCondition("Inspiration")){
				this.addCondition("Inspiration")
			}
		} else{
			this.removeCondition("Inspiration");
		}

		if(this.isPlayer() && find_pc_by_player_id(this.options.id, false)?.inspiration){
			this.options.conditions = find_pc_by_player_id(this.options.id, false).conditions
		}
		if (this.options.healthauratype == 'condition-bloodied-50' ){
			if (this.hpPercentage <= 50) {
				if(!this.hasCondition("Bloodied"))
					this.addCondition("Bloodied")
			} else {
				this.removeCondition("Bloodied");
			}
		} 
		
		const conditions = this.conditions;
		const conditionsTotal = conditions.length + this.options.custom_conditions.length + (this.options.id in window.JOURNAL.notes && (window.DM || window.JOURNAL.notes[this.options.id].player == true || (window.JOURNAL.notes[this.options.id].player instanceof Array && window.JOURNAL.notes[this.options.id].player.includes(`${window.myUser}`))))

		if (conditionsTotal > 0) {
			let conditionCount = 0;
			

			for (let i = 0; i < this.options.conditions.length; i++) {
				const condition = this.options.conditions[i];
				const conditionName = (typeof condition === "string" ? condition : condition?.name) || "";
				const isExhaustion = conditionName.startsWith("Exhaustion");
				const conditionSymbolName = isExhaustion ? 'exhaustion' : conditionName.toLowerCase();
				const conditionContainer = $("<div class='dnd-condition condition-container' />");
				const symbolImage = $("<img class='condition-img' src='/content/1-0-1449-0/skins/waterdeep/images/icons/conditions/" + conditionSymbolName + ".svg'/>");
				const conditionDescription = isExhaustion ? CONDITIONS.Exhaustion : CONDITIONS[conditionName];

				if(conditionDescription == undefined){ // in case someone selected a condition from a translated character sheet remove it from the conditions array.
					this.options.conditions.splice(i, 1);
					i = i != this.options.conditions.length-1 ? i-1: i;	
					continue;
				}

				conditionContainer.css('width', symbolSize + "px");
				conditionContainer.css("height", symbolSize + "px");
				conditionContainer.css("position", "relative");
				symbolImage.height(symbolSize + "px");
				symbolImage.width(symbolSize + "px");
				conditionContainer.append(symbolImage);
				badge_condition(condition, conditionContainer, conditionSymbolName);
				if (conditionCount >= 3 && !singleRow) {
					moreCond.append(conditionContainer);
				} else {
					cond.append(conditionContainer);
				}
				let noteHover = `<div style="width:100%">
						<div class="tooltip-header">
				       	 	<div class="tooltip-header-icon">
				            
					        	</div>
					        <div class="tooltip-header-text">
					            ${conditionName}
					        </div>
					        <div class="tooltip-header-identifier tooltip-header-identifier-condition">
					           Condition
					        </div>
			    		</div>
				   		<div class="tooltip-body note-text">
					        <div class="tooltip-body-description">
					            <div class="tooltip-body-description-text note-text">
					                ${conditionDescription.replaceAll(/\[(\/)?condition\]/gi, '')}
					            </div>
					        </div>
					    </div>
					</div>`


							
				let flyoutLocation = convert_point_from_map_to_view(parseInt(this.options.left), parseInt(this.options.top))
		
				let hoverConditionTimer;
				conditionContainer.on({
					'mouseover': function(e){
						clearTimeout(hoverConditionTimer);
						hoverConditionTimer = setTimeout(function () {
			            	build_and_display_sidebar_flyout(e.clientY, function (flyout) {
					           setup_tooltip_flyout(flyout, noteHover, ['note-flyout'], e)
					        });
			        	}, 500);		
					
					},
					'mouseout': function(e){
						clearTimeout(hoverConditionTimer);
						hoverConditionTimer = undefined;
						remove_tooltip(500);
					}
			
			    });
				conditionCount++;
			}

			for (let i = 0; i < this.options.custom_conditions.length; i++) {
				//convert from old colored conditions
				if(this.options.custom_conditions[i].name == undefined){
					if(this.options.custom_conditions[i].includes('Inspiration')){
						this.options.custom_conditions.splice(i, 1)
						i -= 1;
						continue;
					}
					this.options.custom_conditions.push({
						'name': DOMPurify.sanitize( this.options.custom_conditions[i],{ALLOWED_TAGS: []}),
						'text': ''
					});
					this.options.custom_conditions.splice(i, 1)
					i -= 1;
					continue;
				}
				if(this.options.custom_conditions[i].name == 'Flamed'){
					this.options.custom_conditions[i].name = 'Burning'
				}
				//Security logic to prevent HTML/JS from being injected into condition names.
				const conditionName = DOMPurify.sanitize( this.options.custom_conditions[i].name,{ALLOWED_TAGS: []});
				const conditionText = DOMPurify.sanitize( this.options.custom_conditions[i].text,{ALLOWED_TAGS: []});
				const conditionSymbolName = DOMPurify.sanitize( conditionName.replaceAll(' ','_').toLowerCase(),{ALLOWED_TAGS: []});
				const conditionContainer = $(`<div id='${conditionName}' class='condition-container' />`);
				const conditionDescription = CONDITIONS[conditionName];
				let symbolImage;
				if (conditionName.startsWith('#')) {
					symbolImage = $(`<div class='condition-img custom-condition text' style='background: ${conditionName}'><svg viewBox="0 0 100 100">
									  <text class='custom-condition-text' font-size='80'>${conditionText.length>0 ? [...conditionText][0] : ''}</text>
									</svg></div>`);
				} else {
					symbolImage = $("<img class='condition-img custom-condition' src='" + window.EXTENSION_PATH + "assets/conditons/" + conditionSymbolName + ".png'/>");
				}

				symbolImage.attr('title', (conditionText != '') ? conditionText : (conditionName.startsWith("#") ? '' : conditionName));
				conditionContainer.css('width', symbolSize + "px");
				conditionContainer.css("height", symbolSize + "px");
				conditionContainer.css("position", "relative");
				symbolImage.height(symbolSize + "px");
				symbolImage.width(symbolSize + "px");
				conditionContainer.append(symbolImage);
				badge_condition(this.options.custom_conditions[i], conditionContainer, conditionSymbolName);
				if (conditionCount % 2 != 0 && !singleRow) {
					if (conditionSymbolName === "concentration") {
						moreCond.prepend(conditionContainer);
					} else {
						moreCond.append(conditionContainer);
					}
				} else {
					if (conditionSymbolName === "concentration") {
						cond.prepend(conditionContainer);
					} else {
						cond.append(conditionContainer);
					}
				}
				if(conditionDescription != undefined){
					let noteHover = `<div style="width:100%">
									<div class="tooltip-header">
							       	 	<div class="tooltip-header-icon">
							            
								        	</div>
								        <div class="tooltip-header-text">
								            ${conditionName}
								        </div>
								        <div class="tooltip-header-identifier tooltip-header-identifier-condition">
								           Condition
								        </div>
						    		</div>
							   		<div class="tooltip-body note-text">
								        <div class="tooltip-body-description">
								            <div class="tooltip-body-description-text note-text">
								                ${conditionDescription.replaceAll(/\[(\/)?condition\]/gi, '')}
								            </div>
								        </div>
								    </div>
								</div>`
				
				
											
					let flyoutLocation = convert_point_from_map_to_view(parseInt(this.options.left), parseInt(this.options.top))
			
					let hoverConditionTimer;
					conditionContainer.on({
						'mouseover': function(e){
							clearTimeout(hoverConditionTimer);
							hoverConditionTimer = setTimeout(function () {
				            	build_and_display_sidebar_flyout(e.clientY, function (flyout) {
									setup_tooltip_flyout(flyout, noteHover, ['note-flyout'], e)
						        });
				        	}, 500);		
						
						},
						'mouseout': function(e){
							clearTimeout(hoverConditionTimer);
							remove_tooltip(500);
						}
				
				    });	
				}
				conditionCount++;
			}
			// CHECK IF ADDING NOTE CONDITION
			if (this.options.id in window.JOURNAL.notes && (window.DM || window.JOURNAL.notes[this.options.id].player == true || (window.JOURNAL.notes[this.options.id].player instanceof Array && window.JOURNAL.notes[this.options.id].player.includes(`${window.myUser}`)))) {
				const conditionName = "note"
				const conditionContainer = $(`<div id='${conditionName}' class='condition-container' />`);
				const symbolImage = $("<img class='condition-img note-condition' src='" + window.EXTENSION_PATH + "assets/conditons/note.svg'/>");


				conditionContainer.dblclick(function(){
					window.JOURNAL.display_note(self.options.id);
				})

				let noteHover = `<div style="width:100%"> 
									<div class="tooltip-header">
							       	 	<div class="tooltip-header-icon">
							            
								        	</div>
								        <div class="tooltip-header-text">
								            ${window.JOURNAL.notes[this.options.id].title}
								        </div>
								        <div class="tooltip-header-identifier tooltip-header-identifier-condition">
								           Note
								        </div>
						    		</div>
							   		<div class="tooltip-body note-text">
								        <div class="tooltip-body-description">
								            <div class="tooltip-body-description-text note-text">
								                ${window.JOURNAL.notes[this.options.id].text}
								            </div>
								        </div>
								    </div>
								</div>`


							
				let flyoutLocation = convert_point_from_map_to_view(parseInt(this.options.left), parseInt(this.options.top))
				const noteId = this.options.id;
				let hoverNoteTimer;
				const tokenId=this.options.id;
				conditionContainer.on({
					'mouseover': function(e){
						clearTimeout(hoverNoteTimer);
						hoverNoteTimer = setTimeout(function () {
			            	build_and_display_sidebar_flyout(e.clientY, async function (flyout) {
					            setup_tooltip_flyout(flyout, noteHover, ['note-flyout'], e, {id:noteId});
					        });
			        	}, 500);		
					
					},
					'mouseout': function(e){
						clearTimeout(hoverNoteTimer);
						hoverNoteTimer = undefined;
						remove_tooltip(500);
					}
			
			    });
			
			    
							


				conditionContainer.css('width', symbolSize + "px");
				conditionContainer.css("height", symbolSize + "px");
				conditionContainer.css("position", "relative");				
				symbolImage.height(symbolSize + "px");
				symbolImage.width(symbolSize + "px");
				conditionContainer.append(symbolImage);
				if (conditionCount >= 3 && !singleRow) {
					moreCond.append(conditionContainer);
				} else {
					cond.append(conditionContainer);
				}
				conditionCount++;
			}

		}
				
		
		if (parent) {
			parent.find(".conditions").remove();
			parent.append(cond);
			parent.append(moreCond);
		} else {
			return [cond, moreCond];
		}
	}
	/**
	 * Moves a token to x/y position. Returns if canMove is true so the helper in jquery draggable can be updated accordingly
	 * @param placedToken token element in dom
	 * @param ctx canvas context to check against moveable area.
	 */
	setTokenDragPos(tokenX, tokenY, placedToken, ctxImageData){
		try{
			const token = this;
			let canMove = true;
			if(!window.DM && window.playerTokenAuraIsLight){
				const left = (tokenX + (parseFloat(token.sizeWidth()) / 2)) / parseFloat(window.CURRENT_SCENE_DATA.scale_factor);
				const top = (tokenY + (parseFloat(token.sizeHeight()) / 2)) / parseFloat(window.CURRENT_SCENE_DATA.scale_factor);
				if(typeof left != 'number' || isNaN(left) || typeof top != 'number' || isNaN(top)){
					showErrorMessage(
						new Error(`One of these values is not a number: Size: ${token.sizeWidth()}, Scene Scale: ${window.CURRENT_SCENE_DATA.scale_factor}, x: ${tokenX}, y: ${tokenY}`),
						`To fix this, have the DM delete your token and add it again. Refreshing the page will sometimes fix this as well.`
					)
					$(placedToken).trigger('mouseup');
					return false;
				}				

				
				
				if(!token.isAoe()){
					if(!window.DM && (ctxImageData.height < top || ctxImageData.width < left || left < 0 || top < 0)){
						canMove=false
					}
					else{							
						const pixeldata = window.EXPERIMENTAL_SETTINGS.dragLight == true ? window.moveOffscreenCanvasMaskContext.getImageData(left, top, 1, 1).data : getPixelFromImageData(ctxImageData, left, top);	
						
						if(pixeldata[0]<253 || pixeldata[1]<253 || pixeldata[2]<253){
							canMove = false;
						}
					}

					
					if (canMove){	
						window.oldTokenPosition[token.options.id] = {
							left: tokenX,
							top: tokenY
						};				
					}else{
						window.oldTokenPosition[token.options.id] = (window.oldTokenPosition[token.options.id] != undefined) ? window.oldTokenPosition[token.options.id] : {left: parseFloat(token.orig_left), top: parseFloat(token.orig_top)};
						tokenX = window.oldTokenPosition[token.options.id].left;
						tokenY = window.oldTokenPosition[token.options.id].top;
					}
				}
			}
			//we round css values at the final step to prevent sub pixel rendering which causes blurriness or stetching the token image
			placedToken.style.left = `${Math.round(tokenX)}px`;
			placedToken.style.top = `${Math.round(tokenY)}px`;

			token.options.left = `${Math.round(tokenX)}px`;
			token.options.top = `${Math.round(tokenY)}px`;
								
			const tokMidLeft = Math.round(tokenX) + parseFloat(token.sizeWidth())/2
			const tokMidTop = Math.round(tokenY) + parseFloat(token.sizeHeight())/2
			const idReplaced = token.options.id.replaceAll("/", "");
			
			const selEls = window.tokenVisionQuery[idReplaced] ? window.tokenVisionQuery[idReplaced].elements : document.querySelectorAll(`#aura_${idReplaced}, #light_${idReplaced}, #vision_${idReplaced}, #vision_devilsight_${idReplaced}, #vision_truesight_${idReplaced}, [data-darkness='darkness_${idReplaced}']`);
			selEls.forEach((el) => {
				const selElWidth = parseFloat(el.style.width) / 2;
				const selElHeight = parseFloat(el.style.height) / 2;
				const auraLeft = tokMidLeft / window.CURRENT_SCENE_DATA.scale_factor - selElWidth;
				const auraTop = tokMidTop / window.CURRENT_SCENE_DATA.scale_factor - selElHeight;
				el.style.left = `${auraLeft}px`;
				el.style.top = `${auraTop}px`;
			})
			const notATokenEls = window.tokenVisionQuery[idReplaced] ? window.tokenVisionQuery[idReplaced].notATokenElements : document.querySelectorAll(`[data-notatoken='notatoken_${token.options.id}'], [data-darkness='darkness__${token.options.id}']`);
			notATokenEls.forEach((selEl) => {
				selEl.style.left = `${parseFloat(token.options.left) / window.CURRENT_SCENE_DATA.scale_factor}px`,
				selEl.style.top = `${parseFloat(token.options.top) / window.CURRENT_SCENE_DATA.scale_factor}px`
			})
			return canMove;
		} catch(error){
			showError(error);
			return false;
		}			
	}	
	assignLightVisionOptions(){
		if(this.options.light1?.feet == undefined){
			this.options.light1 ={
				feet: 0,
				color: (window.TOKEN_SETTINGS?.light1?.color) ? window.TOKEN_SETTINGS.light1.color : 'rgba(255, 255, 255, 1)'
			}
		}
		if(this.options.light2?.feet == undefined){
			this.options.light2 = {
				feet: 0,
				color: (window.TOKEN_SETTINGS?.light2?.color) ? window.TOKEN_SETTINGS.light2.color : 'rgba(142, 142, 142, 1)'
			}
		}


		let vision = {
			darkvision: 0,
			devilsight: 0,
			truesight: 0
		}

		if(this.isPlayer()){		
			let pcData = find_pc_by_player_id(this.options.id, false);
			if(pcData && pcData.senses.length > 0) {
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
		else if(this.isMonster()){
				if(window.monsterListItems){
					let monsterSidebarListItem = this.options.monster == "open5e" ? window.open5eListItems.filter((d) => this.options.itemId == d.id)[0] : window.monsterListItems.filter((d) => this.options.monster == d.id)[0] ;	
					if(!monsterSidebarListItem){
						for(let i in encounter_monster_items){
							if(encounter_monster_items[i].some((d) => this.options.monster == d.id)){
								monsterSidebarListItem = encounter_monster_items[i].filter((d) => this.options.monster == d.id)[0]
								break;
							}
						}
					}
					
					if(monsterSidebarListItem){
						vision = get_monster_senses(monsterSidebarListItem.monsterData.senses)
					}
				} 
		}

		if(this.options.vision?.feet == undefined){
			this.options.vision = {
				feet: vision.darkvision.toString(),
				color: (window.TOKEN_SETTINGS?.vision?.color) ? window.TOKEN_SETTINGS.vision.color : 'rgba(142, 142, 142, 1)'
			}
		}
		if(this.options.truesight?.feet == undefined){
			this.options.truesight = {
				feet: vision.truesight.toString(),
				color: (window.TOKEN_SETTINGS?.truesight?.color) ? window.TOKEN_SETTINGS.truesight.color : 'rgba(142, 142, 142, 1)'
			}
		}
		if(this.options.devilsight?.feet == undefined){
			this.options.devilsight = {
				feet: vision.devilsight.toString(),
				color: (window.TOKEN_SETTINGS?.devilsight?.color) ? window.TOKEN_SETTINGS.devilsight.color : 'rgba(142, 142, 142, 1)'
			}
		}
		

	}
	deboucePlaceSync = mydebounce(()=>{
		this.place_sync_persist();
	})
	throttlePlace = throttle((animationDuration, sceneId = window.CURRENT_SCENE_DATA.id, callback=()=>{}) => {
		if(window.all_token_objects?.[this.options.id] != undefined)
			window.all_token_objects[this.options.id].options = $.extend(true, {}, this.options);
		if(sceneId != window.CURRENT_SCENE_DATA.id){
			console.warn('Attempted to add token not part of this scene. Most likely due to fast map swaps and the throttle time on token placement.', this, 'From:', sceneId, 'On:', window.CURRENT_SCENE_DATA);
			return;
		}
		try{
			let selector = "div[data-id='" + this.options.id + "']";
			let old = $("#tokens").find(selector);
			let self = this;

			if(old.hasClass('pause_click')) {
				setTimeout(() => {
					this.throttlePlace(animationDuration, sceneId, callback);
				}, 1000);
				return;
			}
			if(!this.options.id.includes('exampleToken') && (isNaN(parseFloat(this.options.left)) || isNaN(parseInt(this.options.top)))){// prevent errors with NaN positioned tokens - delete them as catch all. 
				this.options.deleteableByPlayers = true;
				this.delete();
				return;
			}
			if(this.isPlayer() || this.getCustomPcUrl().pcURL){ // put this here so it's removed from existing tokens
				removeUnusedPlayerData(this.options);
			}
			if(this.options.combatGroupToken){
				this.options.left = '0px';
				this.options.top = '0px';
			}
			if (animationDuration == undefined || parseFloat(animationDuration) == NaN) {
				animationDuration = 1000;
			}

			/* UPDATE COMBAT TRACKER */
			this.update_combat_tracker()
			const underdarknessDivisor = this.options.underDarkness && !this.options.exampleToken ? parseInt(window.CURRENT_SCENE_DATA.scale_factor) : 1;
			const imageScale = (this.options.imageSize != undefined) ? this.options.imageSize : 1;
			const imageOffsetX = this.options.offset?.x;
			const imageOffsetY = this.options.offset?.y;
			const imageOpacity = (this.options.imageOpacity != undefined) ? this.options.imageOpacity : 1;
			const imageZoom = this.options.imageZoom != undefined ? parseFloat(this.options.imageZoom): undefined;
			const newInset = imageZoom != undefined ? 49.5 * imageZoom/100 : undefined;
			let rotation = 0;
			const heading = this.options.imageHeading || 0;			
			
			if (this.options.rotation != undefined) {
				rotation = this.options.rotation;
			}
			if(this.options.groupId != undefined){
				old.attr('data-group-id', this.options.groupId)
			}
			else{
				old.removeAttr('data-group-id')
			}		
			this.assignLightVisionOptions();
			if (old.length > 0) {
				const hasDraggable = old.hasClass('ui-draggable');
				
				if(this.options.type == 'door'){
					this.options.size = 50;
					if (this.options.name) {
						old.attr("data-name", this.options.name);
					}else{
						old.removeAttr("data-name")
					}
					old.attr("data-always-show-name", this.options.alwaysshowname && this.options.name?.length>0);				
					setTokenLight(old, this.options);
					redraw_light();
					door_note_icon(this.options.id);
					if(this.options.teleporterCoords != undefined){
						old.toggleClass('linked', true);
					}
					return;
				} else if (!hasDraggable) {
					console.warn(`Token.place(): draggable not initialized for token ${this.options.id} — skipping draggable enable/disable`);
				}
				if(window.CURRENT_SCENE_DATA.disableSceneVision == 1 && !window.DM)
					check_single_token_visibility(this.options.id);

				if (old.css("left") != this.options.left || old.css("top") != this.options.top){
					remove_selected_token_bounding_box();

					if(old.is(':animated') && animationDuration > 100){
						// this token is being moved quickly, speed up the animation
						animationDuration = 100;
					}

					old.animate(
					{
						left: this.options.left,
						top: this.options.top,
					}, { duration: animationDuration, queue: true, complete: async function() {
							const darknessMoved = (self.options.darkness || self.options.tokenWall) ? true : false;
							if (darknessMoved){
								redraw_drawn_light(darknessMoved);
							}
											
							if(window.EXPERIMENTAL_SETTINGS.dragLight == true)
								throttleLight(darknessMoved);
							else
								debounceLightChecks(darknessMoved)
						}
					});	
				}
					

					
				old.find(".token-image").css("transform", imageTransform);
				old.css({
					"--token-scale": imageScale,
					"--token-rotation": `${rotation}deg`,
					'--token-heading': `${heading}deg`,
					"--token-flip-x": tokenFlipX(this),
					"--offsetX": imageOffsetX != undefined ? `${parseFloat(imageOffsetX) / 90 * this.options.size }px` : '0px',
					"--offsetY": imageOffsetY != undefined ? `${parseFloat(imageOffsetY) / 90 * this.options.size }px` : '0px',
					"--image-opacity": `${imageOpacity}`,
					"--view-box": `inset(${newInset}% ${newInset}% ${newInset}% ${newInset}%)`, // will be used for object-view-box when supported in firefox
					"--image-zoom": imageZoom == undefined ? ``: `${imageZoom+100}%` //adjust from viewbox to background-size property due to firefox not supporting it

				});
				$(`.isAoe[data-id='${this.options.id}']:not(.token)`).css({
					'--token-rotation': `${rotation}deg`,
					'--token-heading': `${heading}deg`,					
					'--token-scale': imageScale,
					'--token-flip-x': tokenFlipX(this)
				})
		
				
				let selector = "tr[data-target='"+this.options.id+"']";
				let entry = $("#combat_area").find(selector);
				if((!(this.options.name) || (!(this.options.revealname)) && !this.isPlayer() && !window.DM)) {
					old.toggleClass('hasTooltip', false);
					entry.toggleClass('hasTooltip', false);
					entry.removeAttr("data-name");
				}	
				else if (this.options.name) {
					if ((window.DM || this.isPlayer() || this.options.revealname)) {
						old.attr("data-name", this.options.name);
						old.toggleClass('hasTooltip', true);
						entry.attr("data-name", this.options.name);
						entry.toggleClass('hasTooltip', true);
					}
				}

				let tokenBorderWidth = (this.options.underDarkness == true) ? (this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps * 2 / window.CURRENT_SCENE_DATA.scale_factor)+"px" : (this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps * 2)+"px";
				old.find(".token-image").css("--token-border-width", tokenBorderWidth);

				if (Math.round(old.width()) !== Math.round(this.sizeWidth()) || Math.round(old.height()) !== Math.round(this.sizeHeight())) {
					// NEED RESIZING			
					old.find(".token-image").css({
						"max-width": this.sizeWidth(),
						"max-height": this.sizeHeight()
					});

					if($('#loadingStyles').length == 0)
					{
						old.animate({
							width: this.sizeWidth(),
							height: this.sizeHeight()
						}, { duration: animationDuration, queue: false });
					}
					
					$(`.isAoe[data-id='${this.options.id}']:not(.token)`).css({
						"max-width": this.sizeWidth()/window.CURRENT_SCENE_DATA.scale_factor,
						"max-height": this.sizeHeight()/window.CURRENT_SCENE_DATA.scale_factor
					})
					$(`.isAoe[data-id='${this.options.id}']:not(.token) .token-image`).css({
						"max-width": this.sizeWidth()/window.CURRENT_SCENE_DATA.scale_factor,
						"max-height": this.sizeHeight()/window.CURRENT_SCENE_DATA.scale_factor
					})

					$(`.isAoe[data-id='${this.options.id}']:not(.token)`).animate({
						width: this.sizeWidth()/window.CURRENT_SCENE_DATA.scale_factor,
						height: this.sizeHeight()/window.CURRENT_SCENE_DATA.scale_factor
					}, { duration: animationDuration, queue: false });


					let bar_height = Math.floor(this.sizeHeight() * 0.2);

					if (bar_height > 60)
						bar_height = 60;

					let fs = Math.floor(bar_height / 1.3) + "px";
					old.css("font-size",fs);
				}
				
				let zindexdiff=(typeof this.options.zindexdiff == 'number') ? this.options.zindexdiff : Math.round(17/(this.sizeWidth()/window.CURRENT_SCENE_DATA.hpps));
				this.options.zindexdiff = Math.max(zindexdiff, -5000);
				let zConstant = this.options.underDarkness || this.options.tokenStyleSelect == 'definitelyNotAToken' ? 5000 : 10000;
				old.css("z-index", this.options.tokenStyleSelect == 'roof' ? 2147483647 : `calc(${zConstant} + var(--z-index-diff))`);
				old.css("--z-index-diff", zindexdiff);

				this.update_opacity(old);
				this.build_conditions(old);
				if(window.DM) {
					const combatRow = $(`#combat_area tr[data-target='${this.options.id}']`);
					if(combatRow.length){
						this.build_conditions($(`#combat_area tr[data-target='${this.options.id}']`), true);
					}
				}
				if (this.selected) {
					old.addClass("tokenselected");
					toggle_player_selectable(this, old)
					$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${this.options.id}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
				}
				else {
					old.css("border", "");
					old.removeClass("tokenselected");
					$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${this.options.id}']`).toggleClass('selected-token', false);
				}
				const dataImg = old.find(".token-image>[data-img]");
				let oldImage =  dataImg.length > 0 ? dataImg : old.find(".token-image");
				const imageSrc = this.options.imgsrc;
				if (!imageSrc.startsWith("class")){
					if(imageSrc.startsWith('above-bucket-not-a-url')){
						
						const fileSrc = imageSrc.replace('above-bucket-not-a-url', '');
						if (!oldImage.attr('src')?.includes(encodeURI(fileSrc))) {
							getAvttStorageUrl(imageSrc, true).then((url) => {
								let oldFileExtension = oldImage.attr("src").split('.')[oldImage.attr("src").length - 1]
								let newFileExtention = parse_img(imageSrc.split('.')[imageSrc.split('.').length - 1]);
								let imgClass = oldImage.attr('class')?.replaceAll('div-token-image', '');
								let video = false;
								if (oldFileExtension !== newFileExtention || window.videoTokenOld[this.options.id] != this.options.videoToken) {
									oldImage.remove();
									
									let tokenImage;
									if (this.options.videoToken == true || ['.mp4', '.webm', '.m4v'].some(d => imageSrc.includes(d))) {
										tokenImage = $("<video disableRemotePlayback autoplay loop muted style='transform:" + imageTransform + "' class='" + imgClass + " div-token-image'/>");
										video = true;
									}
									else {
										tokenImage = $("<div data-div-image='true' style='transform:"+imageTransform+"' class='" + imgClass + " div-token-image'/>");
									}
									oldImage = tokenImage;
									old.append(tokenImage);
									old.find('.token-image ~ .token-image').remove();	
								}
								window.videoTokenOld[this.options.id] = this.options.videoToken;
								let underDarkImage;
								const underDarkToken = $(`[data-notatoken='notatoken_${this.options.id}']`)
								if (underDarkToken.length > 0) {
									underDarkToken.find('.token-image').remove();
									underDarkImage = oldImage.clone();
									underDarkToken.append(underDarkImage);
								}
								
								$(`#combat_area tr[data-target='${this.options.id}'] img[class*='Avatar']`).attr("src", parse_img(url));
								oldImage.attr('src', url);
								oldImage.css('background', `url(${url})`);
								if(underDarkImage){
									underDarkImage.attr('src', url);
									underDarkImage.css('background', `url(${url})`);
								}
								this.update_health_aura(old)

								oldImage.off('dblclick.highlightToken').on('dblclick.highlightToken', function (e) {
									self.highlight(true); // dont scroll
									let data = {
										id: self.options.id
									};
									window.MB.sendMessage('custom/myVTT/highlight', data);
								})

								oldImage.off('click.selectToken').on('click.selectToken', function () {
									let parentToken = $(this).parent(".VTTToken");
									if (parentToken.hasClass("pause_click")) {
										return;
									}
									let tokID = parentToken.attr('data-id');
									let groupID = parentToken.attr('data-group-id');
									let thisSelected = !(parentToken.hasClass('tokenselected'));
									if (shiftHeld == false) {
										deselect_all_tokens(true);
									}
									if (thisSelected == true) {
										parentToken.addClass('tokenselected');
										toggle_player_selectable(window.TOKEN_OBJECTS[tokID], parentToken)
										$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${tokID}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
									} else {
										parentToken.removeClass('tokenselected');
										$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${tokID}']`).toggleClass('selected-token', false);
									}

									window.TOKEN_OBJECTS[tokID].selected = thisSelected;

									if (window.DM) {
										$("[id^='light_']").css('visibility', "visible");
									}
									draw_selected_token_bounding_box(); // update rotation bounding box
								});
							
							});
						}
						
					}
					else if(oldImage.attr("src")!=parse_img(imageSrc) || window.videoTokenOld[this.options.id] != this.options.videoToken){
						let oldFileExtension = oldImage.attr("src")?.split('.')[oldImage.attr("src").length-1]
						let newFileExtention = parse_img(imageSrc.split('.')[imageSrc.split('.').length-1]);
						let imgClass = oldImage.attr('class')?.replaceAll('div-token-image', '');
						let video = false;
						if(oldFileExtension !== newFileExtention || window.videoTokenOld[this.options.id] != this.options.videoToken){
							oldImage.remove();
							
							let tokenImage;
							if(this.options.videoToken == true || ['.mp4', '.webm','.m4v'].some(d => imageSrc.includes(d))){
								tokenImage = $("<video disableRemotePlayback autoplay loop muted style='transform:"+imageTransform+"' class='"+imgClass+" div-token-image'/>");			
								video = true;
							} 
							else{
								tokenImage = $("<div data-div-image='true' style='transform:"+imageTransform+"' class='"+imgClass+" div-token-image'/>");
							}
							oldImage = tokenImage;
							old.append(tokenImage);
							old.find('.token-image ~ .token-image').remove();
							const underDarkToken = $(`[data-notatoken='notatoken_${this.options.id}']`)
							if (underDarkToken.length > 0) {
								underDarkToken.find('.token-image').remove();
								const underDarkImage = tokenImage.clone();
								underDarkImage.find('.token-image ~ .token-image').remove();
								underDarkToken.append(underDarkImage);
								updateTokenSrc(imageSrc, underDarkImage, video)
							}
						}
						window.videoTokenOld[this.options.id] = this.options.videoToken;
						
						updateTokenSrc(imageSrc, oldImage, video)
						$(`#combat_area tr[data-target='${this.options.id}'] img[class*='Avatar']`).attr("src", parse_img(this.options.imgsrc));
						oldImage.off('dblclick.highlightToken').on('dblclick.highlightToken', function(e) {
							self.highlight(true); // dont scroll
							let data = {
								id: self.options.id
							};
							window.MB.sendMessage('custom/myVTT/highlight', data);
						})

						oldImage.off('click.selectToken').on('click.selectToken', function() {
							let parentToken = $(this).parent(".VTTToken");
							if (parentToken.hasClass("pause_click")) {
								return;
							}
							let tokID = parentToken.attr('data-id');
							let groupID = parentToken.attr('data-group-id');
							let thisSelected = !(parentToken.hasClass('tokenselected'));
							if (shiftHeld == false) {
								deselect_all_tokens(true);
							}
							if (thisSelected == true) {
								parentToken.addClass('tokenselected');
								toggle_player_selectable(window.TOKEN_OBJECTS[tokID], parentToken)
								$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${tokID}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
							} else {
								parentToken.removeClass('tokenselected');
								$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${tokID}']`).toggleClass('selected-token', false);
							}				

							window.TOKEN_OBJECTS[tokID].selected = thisSelected;
					
							if(window.DM){
						   		$("[id^='light_']").css('visibility', "visible");
						   	}
							draw_selected_token_bounding_box(); // update rotation bounding box
						});
					}

					if(this.options.disableborder && !this.options.aoeImageBorder){
						oldImage.css("border-width","0");
					}
					else{
						oldImage.css("border-width","");
					}
					if(!this.options.id.includes('exampleToken') && !this.options.combatGroupToken){
						setTokenAuras(old, this.options);
						setTokenLight(old, this.options);
						setTokenBase(old, this.options);
					}
					setTokenBase($(`[data-notatoken='notatoken_${this.options.id}']`), this.options);
					if(this.options.audioChannel){
						setAudioAura(old, this.options)
					}
					
					if(!(this.options.square) && !oldImage.hasClass('token-round')){
						oldImage.addClass("token-round");
					}

					if(old.find(".token-image").hasClass('token-round') && (this.options.square) ){
						oldImage.removeClass("token-round");
					}
					if(this.options.legacyaspectratio == false) {
						// if the option is false, the token was either placed after the option was introduced, or the user actively chose to use the new option
						oldImage.addClass("preserve-aspect-ratio");
					} else {
						// if the option is undefined, this token was placed before the option existed and should therefore use the legacy behavior
						// if the option is true, the user actively enabled the option
						oldImage.removeClass("preserve-aspect-ratio");
					}
				}
				else{
					// token is an aoe div that uses styles instead of an image
					// do something with it maybe?
					// re-calc the border width incase the token has changed size
					oldImage.css(`transform:${imageTransform};`)

				}

				oldImage.css("max-height", this.sizeHeight());
				oldImage.css("max-width", this.sizeWidth());



				if(this.options.lockRestrictDrop == undefined){
					if(this.options.restrictPlayerMove){
						this.options.lockRestrictDrop = "restrict"
					}
					if(this.options.locked){
						this.options.lockRestrictDrop = "lock"
					}
				}
				else{
					if(this.options.lockRestrictDrop == "restrict"){
						this.options.restrictPlayerMove = true;
						this.options.locked = false;
					}
					else if(this.options.lockRestrictDrop == "lock" || this.options.lockRestrictDrop == "declutter"){
						this.options.locked = true;
					}
					else if(this.options.lockRestrictDrop == "none"){
						this.options.locked = false;
						this.options.restrictPlayerMove = false;
					}
				}

				if((!window.DM && this.options.restrictPlayerMove && !this.isCurrentPlayer() && this.options.share_vision != true &&  this.options.share_vision != window.myUser) || this.options.locked){
					if(!window.DM || (window.DM && !$('#select_locked>div.ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active'))){
						if (hasDraggable) old.draggable("disable");
						old.removeClass("ui-state-disabled"); // removing this manually.. otherwise it stops right click menu
					}
				}
				else if((window.DM && this.options.restrictPlayerMove && !this.isCurrentPlayer() && this.options.share_vision != true &&  this.options.share_vision != window.myUser) || !this.options.locked || (window.DM && !$('#select_locked>div.ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active'))){
					if (hasDraggable) old.draggable("enable");
				}
				else if(!window.DM && ((!this.options.restrictPlayerMove  && !this.isCurrentPlayer())) || !this.options.locked){
					if (hasDraggable) old.draggable("enable");
				}
				if(!this.options.id.includes('exampleToken')){
					old.toggleClass('lockedToken', this.options.locked==true)
					old.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
				}
				this.update_health_aura(old);

				// store custom token info if available
				if (typeof this.options.tokendatapath !== "undefined" && this.options.tokendatapath != "") {
					old.attr("data-tokendatapath", this.options.tokendatapath);
				}
				if (typeof this.options.tokendataname !== "undefined") {
					old.attr("data-tokendataname", this.options.tokendataname);
				}
				if(this.options.darkness){

					let copyImage = $(`[data-darkness='darkness_${this.options.id}']`);
					copyImage.css({
						'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
						'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
						width: `var(--token-width)`,
						height: `var(--token-height)`,
						'max-width': `var(--token-width)`,
						'max-height': `var(--token-height)`,
						'--z-index-diff': old.css('--z-index-diff'),
						'--token-scale': old.css('--token-scale'),
						'--token-rotation': old.css('--token-rotation'),
						'--token-heading': old.css('--token-heading'),						
						'--token-flip-x': old.css('--token-flip-x')						
					})
					copyImage.animate({
							left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
							top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
						}, 
						{ 
							duration: animationDuration, queue: true, complete: async function() {
								const darknessMoved = (self.options.darkness || self.options.tokenWall) ? true : false;
								if (darknessMoved)
									redraw_drawn_light(darknessMoved);
								
								if(window.EXPERIMENTAL_SETTINGS.dragLight == true)
									throttleLight(darknessMoved);
								else
									debounceLightChecks(darknessMoved)
							}
						}
					);
					redraw_drawn_light();
				}
				if(this.options.tokenStyleSelect == 'definitelyNotAToken' || this.options.underDarkness == true){
						old.toggleClass('underDarkness', true);
						if($(`[data-notatoken='notatoken_${this.options.id}']`).length == 0){
							let tokenClone = old.clone();
							tokenClone.css({
								left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
								top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
								'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
								'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
								width: `var(--token-width)`,
								height: `var(--token-height)`,
								'max-width': `var(--token-width)`,
								'max-height': `var(--token-height)`,
								'--z-index-diff': old.css('--z-index-diff'),
								'opacity': this.options.hidden ? '0.5' : '1',
								'--hp-percentage': `${this.hpPercentage}%`,
								'--temp-hp-percentage': `${this.tempHpPercentage}%`,
								"--token-border-width": tokenBorderWidth,
								'border-width': old.find('.token-image').css('border-width'),
			    				"--offsetX": old.css('--offsetX'),
								"--offsetY": old.css('--offsetY'),
								'--token-flip-x': old.css('--token-flip-x'),
								"--view-box": old.css('--view-box'),
								"--image-zoom": old.css('--image-zoom')
							})
					        tokenClone.attr('data-notatoken', `notatoken_${this.options.id}`);
					        tokenClone.children('div:not(.base):not(.token-image):not(.hpvisualbar):not(.dead)').remove();    
					        tokenClone.toggleClass('lockedToken', this.options.locked==true)
							tokenClone.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
							tokenClone.attr('data-name', old.attr('data-name'));
							tokenClone.toggleClass('hasTooltip', $(old).hasClass('hasTooltip'));
					        $('#token_map_items').append(tokenClone);
							if(window.ON_SCREEN_TOKENS[this.options.id] == undefined)
								window.ON_SCREEN_TOKENS[this.options.id] = {};
							window.ON_SCREEN_TOKENS[this.options.id].onScreenDarknessToken = tokenClone;
						}
						else{
							let copyToken = $(`[data-notatoken='notatoken_${this.options.id}']`);
							copyToken.css({
								'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
								'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
								width: `var(--token-width)`,
								height: `var(--token-height)`,
								'max-width': `var(--token-width)`,
								'max-height': `var(--token-height)`,
								'--z-index-diff': old.css('--z-index-diff'),
								'--token-scale': old.css('--token-scale'),
								'--token-rotation': old.css('--token-rotation'),
								'--token-heading': old.css('--token-heading'),
								'--token-flip-x': old.css('--token-flip-x'),
								'opacity': this.options.hidden ? '0.5' : '1',
								'--hp-percentage': `${this.hpPercentage}%`,
								'--temp-hp-percentage': `${this.tempHpPercentage}%`,
								"--token-border-width": tokenBorderWidth,
								'border-width': old.find('.token-image').css('border-width'),
			    				"--offsetX": old.css('--offsetX'),
			    				"--offsetY": old.css('--offsetY'),
								"--image-opacity": old.css('--image-opacity'),
								"--view-box": old.css('--view-box'),
								"--image-zoom": old.css('--image-zoom')
							})
							copyToken.children('div:not(.base):not(.token-image):not(.hpvisualbar):not(.dead)').remove()
							copyToken.toggleClass('lockedToken', this.options.locked==true)
							copyToken.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
							copyToken.attr('data-name', old.attr('data-name'));
							copyToken.toggleClass('hasTooltip', $(old).hasClass('hasTooltip'));
							copyToken.animate({
									left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
									top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
								}, 
								{ 
									duration: animationDuration, queue: true, complete: async function() {
										const darknessMoved = (self.options.darkness || self.options.tokenWall) ? true : false;
									
										if(window.EXPERIMENTAL_SETTINGS.dragLight == true)
											throttleLight(darknessMoved);
										else
											debounceLightChecks(darknessMoved)
									}
								}
							);
						}
						const underDarkToken = $(`[data-notatoken='notatoken_${this.options.id}']`)
						underDarkToken.find('.token-image').remove();
						
						let oldImage = $(`#tokens div[data-id='${this.options.id}'] .token-image`);
						const copyImage = oldImage.clone();
						underDarkToken.append(copyImage);
						if(!this.isAoe()){
							const imageSrc = this.options.imgsrc;
							if (imageSrc.startsWith('above-bucket-not-a-url')) {
								const fileSrc = imageSrc.replace('above-bucket-not-a-url', '');
								if (!copyImage.attr('src')?.includes(encodeURI(fileSrc))) {
									updateTokenSrc(imageSrc, copyImage, this.options.videoToken);
								}
							}
							else if(copyImage.attr('src') != parse_img(imageSrc)){
								updateTokenSrc(parse_img(imageSrc), copyImage, this.options.videoToken);
							}
						}
						
				}  	
				else{
		    		$(`[data-notatoken='notatoken_${this.options.id}']`).remove();
		    		old.toggleClass('underDarkness', false);
		    	}
			}
			else { // adding a new token
				// console.group("new token")
				let tok = $("<div/>");
				
				let bar_height = Math.floor(this.sizeHeight() * 0.2);
				// we don't allow certain options to be set for AOE tokens
				
				if (bar_height > 60)
					bar_height = 60;

				let fs = Math.floor(bar_height / 1.3) + "px";
				tok.css("font-size",fs);
				let tokenMultiplierAdjustment = (window.CURRENT_SCENE_DATA?.scaleAdjustment?.x > window.CURRENT_SCENE_DATA?.scaleAdjustment?.y) ? window.CURRENT_SCENE_DATA.scaleAdjustment.x : (window.CURRENT_SCENE_DATA?.scaleAdjustment?.y) ? window.CURRENT_SCENE_DATA.scaleAdjustment.y : 1;

				if(this.options.type == 'door'){
					this.options.size = 50;
					if (this.options.name) {
						tok.attr("data-name", this.options.name);
					}else{
						tok.removeAttr("data-name")
					}		
					tok.attr("data-always-show-name", this.options.alwaysshowname && this.options.name?.length>0);				
					setTokenLight(tok, this.options);
					redraw_light();
					door_note_icon(this.options.id);
					return;
				}
				if(this.options.gridSquares != undefined){
					this.options.size = window.CURRENT_SCENE_DATA.hpps * this.options.gridSquares * tokenMultiplierAdjustment;
				}
				else{
					this.options.gridSquares = this.options.size / window.CURRENT_SCENE_DATA.hpps * tokenMultiplierAdjustment
				}
				if(this.options.groupId != undefined)
					tok.attr('data-group-id', this.options.groupId)

				if(this.options.reveal_light != undefined){
					if(this.options.reveal_light == 'always' || this.options.reveal_light == true){
						this.options.share_vision = true;
					}
					else{
						this.options.share_vision = false;
					}
					delete this.options.reveal_light;
				}

				let tokenImage
				// new aoe tokens use arrays as imsrc
				let tokenBorderWidth = (this.options.underDarkness == true) ? (this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps * 2 / window.CURRENT_SCENE_DATA.scale_factor)+"px" : (this.sizeWidth() / window.CURRENT_SCENE_DATA.hpps * 2)+"px";
						
				if (!this.isAoe()){
					let imgClass = 'token-image';
					if(this.options.legacyaspectratio == false) {
						imgClass = 'token-image preserve-aspect-ratio';
					}
					const underdarknessDivisor = this.options.underDarkness && !this.options.exampleToken ? parseInt(window.CURRENT_SCENE_DATA.scale_factor) : 1;
					const rotation = (this.options.rotation != undefined) ? this.options.imageSize : 0;
					const heading = (this.options.imageHeading || 0);
					const imageScale = (this.options.imageSize != undefined) ? this.options.imageSize : 1;
					const imageOffsetX = this.options.offset?.x;
					const imageOffsetY = this.options.offset?.y;
					const imageOpacity = (this.options.imageOpacity != undefined) ? this.options.imageOpacity : 1;
					const imageZoom = this.options.imageZoom != undefined ? parseFloat(this.options.imageZoom) : undefined;
					const newInset = imageZoom != undefined ? 49.5 * imageZoom/100 : undefined;
					this.options.imgsrc = update_old_discord_link(this.options.imgsrc) // this might be able to be removed in the future - it's to update maps with tokens already on them
					let video = false;
					if(this.options.videoToken == true || ['.mp4', '.webm','.m4v'].some(d => this.options.imgsrc.includes(d))){
						tokenImage = $("<video disableRemotePlayback autoplay loop muted style='transform:"+imageTransform+"' class='"+imgClass+" div-token-image'/>");
						video = true;
					} 
					else{
						tokenImage = $("<div style='transform:"+imageTransform+"' class='"+imgClass+" div-token-image'/>");
					}
				
					tok.css({
						"--token-scale": imageScale,
						"--token-rotation": `${rotation}deg`,
						"--token-heading": `${heading}deg`,
						"--token-flip-x": tokenFlipX(this),
						"--offsetX": imageOffsetX != undefined ? `${parseFloat(imageOffsetX) / 90 * this.options.size }px` : '0px',
						"--offsetY": imageOffsetY != undefined ? `${parseFloat(imageOffsetY) / 90 * this.options.size }px` : '0px',
						"--image-opacity": `${imageOpacity}`,
						"--view-box": `inset(${newInset}% ${newInset}% ${newInset}% ${newInset}%)`,
						"--image-zoom": imageZoom == undefined ? ``: `${imageZoom+100}%` //adjust from viewbox to background-size property due to firefox not supporting it
					});
					if(!(this.options.square)){	
						tokenImage.addClass("token-round");
					}
					
					
					updateTokenSrc(this.options.imgsrc, tokenImage, video);

					if(this.options.disableborder)
						tok.css("border-width","0");
					else{
						tok.css("--token-border-width",tokenBorderWidth);
					}
					
					tokenImage.css("max-height", this.options.size);
					tokenImage.css("max-width", this.options.size);
			
					tok.toggleClass("isAoe", false);
					tok.toggleClass('lineAoe', false);

				} else {
					tokenImage = build_aoe_token_image(this)

					tok.css({
						"--token-scale": imageScale,
						"--token-rotation": `${rotation}deg`,
						"--token-heading": `${heading}deg`,
						"--token-flip-x": tokenFlipX(this),
					});
					tok.toggleClass("isAoe", true);
					if(this.isLineAoe()){
						tok.toggleClass('lineAoe', true)
					}
				}
				tok.css("--token-rotation", rotation + "deg");
				tok.css("--token-heading", heading + "deg");				



				if(this.options.audioChannel){
					tok.toggleClass('audio-token', true);
					tok.append(`<div class='audio-radius'>`);
					setAudioAura(tok, this.options)
				}
				tokenImage.css({
					"max-height": this.sizeHeight(),
					"max-width": this.sizeWidth()
				});
				if(window.videoTokenOld == undefined){
					window.videoTokenOld = {};
				}
				if(this.options.videoToken == true){
					window.videoTokenOld[this.options.id] = this.options.videoToken;
				}
				


				tok.attr("data-id", this.options.id);

		
				let sameSizeorLargerTokens = Object.fromEntries(
								   Object.entries(window.TOKEN_OBJECTS).filter(
								   		([key, val])=> Math.ceil(window.TOKEN_OBJECTS[key].options.size) >= Math.ceil(this.options.size) && key != this.options.id
								   	)
								);

				let topZIndex = 0;
				if(JSON.stringify(sameSizeorLargerTokens) != '{}'){	
					const tokenObjects = Object.values(sameSizeorLargerTokens);

					tokenObjects.map((token) => {
					  const valueFromObject = token.options.zindexdiff;
					  if(typeof valueFromObject == 'number')
					 	 topZIndex = Math.max(topZIndex, valueFromObject);
					});
				}
			
				
				let zindexdiff=(typeof this.options.zindexdiff == 'number') ? this.options.zindexdiff : topZIndex != 0 ? topZIndex : Math.round(17/(this.sizeWidth()/window.CURRENT_SCENE_DATA.hpps)); 
				this.options.zindexdiff = Math.max(zindexdiff, -5000);

				
				
				tok.width(this.sizeWidth());
				tok.height(this.sizeHeight());
				tok.addClass('token');
				
			   	tok.append(tokenImage);		    
				tok.find('.token-image ~ .token-image').remove();

				tok.attr("data-id", this.options.id);

				tok.addClass("VTTToken");

				this.update_health_aura(tok, true);
				let currentSceneScale = parseFloat(window.CURRENT_SCENE_DATA.scale_factor) ? parseFloat(window.CURRENT_SCENE_DATA.scale_factor) : 1
				
				if(this.options.scaleCreated){
					let scaleCreated = parseFloat(this.options.scaleCreated);
					if (scaleCreated != currentSceneScale) {
						if (currentSceneScale == scaleCreated / window.CURRENT_SCENE_DATA.conversion){
							scaleCreated = currentSceneScale;
						}				
						this.options.top = `${parseFloat(this.options.top) / scaleCreated * currentSceneScale }px`
						this.options.left = `${parseFloat(this.options.left) / scaleCreated * currentSceneScale }px`
						this.options.scaleCreated = currentSceneScale;
					}
				}

				this.options.scaleCreated = currentSceneScale;

				tok.css("position", "absolute");
				tok.css("--z-index-diff", zindexdiff);
				tok.css("top", this.options.top);
				tok.css("left", this.options.left);
				tok.css("opacity", "0.0");
				tok.css("display", "flex");
				tok.css("justify-content", "center");
				tok.css("align-items", "center");
				if(this.options.combatGroupToken){
					tok.toggleClass('groupToken', true)
				}

				const zConstant = this.options.underDarkness || this.options.tokenStyleSelect == 'definitelyNotAToken'  ? 5000 : 10000;
				tok.css("z-index", this.options.tokenStyleSelect == 'roof' ? 2147483647 : `calc(${zConstant} + var(--z-index-diff))`);


				if (typeof this.options.monster !== "undefined")
					tok.attr('data-monster', this.options.monster);

				if ((this.options.name) && (window.DM || this.isPlayer() || this.options.revealname)) {
					tok.attr("data-name", this.options.name);
					tok.addClass("hasTooltip");
				}

				// store custom token info
				if (typeof this.options.tokendatapath !== "undefined" && this.options.tokendatapath != "") {
					tok.attr("data-tokendatapath", this.options.tokendatapath);
				}
				if (typeof this.options.tokendataname !== "undefined") {
					tok.attr("data-tokendataname", this.options.tokendataname);
				}
				if(window.all_token_objects == undefined){
					window.all_token_objects = {};
				}
				if(window.all_token_objects[this.options.id] == undefined){
					window.all_token_objects[this.options.id] = {};
				}
				if(window.all_token_objects[this.options.id].ct_show !== undefined){
					this.options.ct_show = window.all_token_objects[this.options.id].ct_show 
				}
				if (this.options !== undefined){
					window.all_token_objects[this.options.id] = new Token(this.options);
				}
				else if (typeof window.all_token_objects[this.options.id].options.init !== undefined && window.all_token_objects[this.options.id].options.ct_show !== undefined){		
					this.options.init = window.all_token_objects[this.options.id].options.init;
				}
				// CONDITIONS
				this.build_conditions().forEach(cond_bar => {
					tok.append(cond_bar);
				});


				setTokenBase(tok, this.options);
				if (!this.options.id.includes('exampleToken')) {
					const dragHandle = $('<div class="token-drag-handle" title="Drag to move token" aria-label="Drag to move token"><span class="material-symbols-outlined" aria-hidden="true">open_with</span></div>');
					dragHandle.on('click dblclick', function(event) {
						event.stopPropagation();
					});
					tok.append(dragHandle);
				}
				let click = {
					x: 0,
					y: 0
				};
				let currentTokenPosition = {
					x: 0,
					y: 0
				};
				
			 	let ctxImageData;
				let dragFrameRequest = null;
				let pendingDragState = null;

				tok.draggable({
					iframeFix: false,
					grid: [1, 1],
					stop: function (event) {
						event.stopPropagation();
						window.DRAGGING = false;
						window.enable_window_mouse_handlers();

						cancelAnimationFrame(dragFrameRequest);
						dragFrameRequest = null;
						pendingDragState = null;

						
						if(window.TOKEN_OBJECTS[self.options.id] != undefined){
							self.setTokenDragPos(parseFloat(self.options.left), parseFloat(self.options.top), tok[0], ctxImageData);
							self.sync();
						}
						if (window.CURRENT_SCENE_DATA.disableSceneVision == 1 && !window.DM)
							check_single_token_visibility(self.options.id);

						let darknessMoved = (self.options.darkness || self.options.tokenWall) ? true : false;
						if (self.selected && window.dragSelectedTokens.length > 1) {
							for (let tok of window.dragSelectedTokens){
								let id = $(tok).attr("data-id");	
								if (id == self.options.id)
									continue;
								let curr = window.TOKEN_OBJECTS[id];
								if (curr != undefined){
									curr.setTokenDragPos(parseFloat(curr.options.left), parseFloat(curr.options.top), tok, ctxImageData);
									curr.sync();
									if (curr.options?.darkness === true || curr.options.tokenWall)
										darknessMoved = true;
									if (window.CURRENT_SCENE_DATA.disableSceneVision == 1 && !window.DM)
										check_single_token_visibility(curr.options?.id);
								}									
							}												
						}
						ctxImageData = null;
						delete window.tokenVisionQuery;
						if(darknessMoved){
							redraw_drawn_light(darknessMoved);
							redraw_light(darknessMoved);
						}
						else {
							debounceLightChecks();
						}
						//remove cover for smooth drag
						$('.iframeResizeCover').remove();

						tok.removeAttr("data-dragging")
						tok.removeAttr("data-drag-x")
						tok.removeAttr("data-drag-y")
						$(`[data-notatoken][data-id='${self.options.id}']`).toggleClass(['ui-draggable-dragging', 'pause_click'], false);
				
						// finish measuring
						// drop the temp overlay back down so selection works correctly
						$("#capture_mouse").css("z-index", "25")
						if (get_avtt_setting_value("allowTokenMeasurement")){
							WaypointManager.fadeoutMeasuring(window.PLAYER_ID)
						}	
						if(self.isAoe()){
							do_draw_selected_token_bounding_box();
						}							
						
						pauseCursorEventListener = false;
						clearTimeout(window.dragStopTimer);
						window.dragStopTimer = setTimeout(() => {
							$(".pause_click")?.removeClass("pause_click")
							delete window.playerTokenAuraIsLight;
							delete window.dragSelectedTokens;
							delete window.orig_zoom;
						}, 200)
						debounceAudioChecks();							
					},
					start: function (event) {
						try{
							event.stopPropagation();
							//$("#VTT").css('--grid-overlay-on-tmp', '1'); commented out as it's not consistent and is confusing can reasses if we enable other options for grid over
							window.disable_window_mouse_handlers();
							pauseCursorEventListener = true; // we're going to send events from drag, so we don't need the eventListener sending events, too

							window.DRAWFUNCTION = "select"
							window.DRAGGING = true;
							clearTimeout(contextMenuLongPressTimer);
							clearTimeout(window.dragStopTimer);
							window.oldTokenPosition = {};
							
							self.prepareWalkableArea()
							window.orig_zoom = window.ZOOM;

							$(`[data-notatoken][data-id='${self.options.id}']`).toggleClass(['ui-draggable-dragging', 'pause_click'], true);

							if(self.selected == false && $("#tokens .token.tokenselected").length>0){
								for (let tok of $("#tokens .token.tokenselected")){
									let id = $(tok).attr("data-id");
									window.TOKEN_OBJECTS[id].selected = false;
									$("#tokens [data-id='" + id + "']").toggleClass("tokenselected", false)
									$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${id}']`).toggleClass('selected-token', false);
								}
							}
							let playerTokenId = $(`.token[data-id*='${window.PLAYER_ID}']`).attr("data-id");

							self.selected = true;
							window.CURRENTLY_SELECTED_TOKENS.push(self.options.id);
							$("#tokens [data-id='" + self.options.id + "']").toggleClass(["tokenselected", 'pause_click'], true);
							$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${self.options.id}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
							if(tok.is(":animated")){
								self.stopAnimation();
							}
							
							// for dragging behind iframes so tokens don't "jump" when you move past it
							$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));

							self.orig_top = self.options.top;
							self.orig_left = self.options.left;
							
							if(!shiftHeld){
								$(`.token[data-group-id='${self.options.groupId}']:not([style*=' display: none;'])`).toggleClass('tokenselected', true); // set grouped tokens as selected
							}
							
							window.playerTokenAuraIsLight = (window.CURRENT_SCENE_DATA.disableSceneVision == '1') ? false : (playerTokenId == undefined) ? true : window.TOKEN_OBJECTS[playerTokenId].options.auraislight; // used in drag to know if we should check for wall/LoS collision.
							window.dragSelectedTokens = $(`#tokens .token.tokenselected:not(.ui-draggable-disabled), #tokens .token[data-group-id='${self.options.groupId}']`); //set variable for selected tokens that we'll be looking at in drag, deleted in stop.
							window.tokenVisionQuery = {};
							const setDataPos = (id) =>{
								const idReplaced = id.replaceAll("/", "");
								const selEls = document.querySelectorAll(`#aura_${idReplaced}, #light_${idReplaced}, #vision_${idReplaced}, #vision_devilsight_${idReplaced}, #vision_truesight_${idReplaced}`);
								
								selEls.forEach((el) => {
									const style = getComputedStyle(el);
									el.setAttribute('data-left', style.left.replace("px", ""));
									el.setAttribute('data-top', style.top.replace("px", ""));
								});
								const notATokenEls = document.querySelectorAll(`[data-notatoken='notatoken_${id}'], [data-darkness='darkness_${id}']`);
								notATokenEls.forEach((el) => {
									const style = getComputedStyle(el);
									el.setAttribute('data-left', style.left.replace("px", ""));
									el.setAttribute('data-top', style.top.replace("px", ""));
								});

								window.tokenVisionQuery[id] = {
									elements: selEls,
									notATokenElements: notATokenEls
								};
							}
							setDataPos(self.options.id);
							if (self.selected && window.dragSelectedTokens.length>1 && !shiftHeld) {
								for (let tok of window.dragSelectedTokens){
									let id = tok.getAttribute("data-id");
									window.TOKEN_OBJECTS[id].selected = true;
									$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${id}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
							
									$(tok).addClass("pause_click");
									if($(tok).is(":animated")){
										window.TOKEN_OBJECTS[id].stopAnimation();
									}
									if (id != self.options.id) {
										let curr = window.TOKEN_OBJECTS[id];
										curr.orig_top = curr.options.top;
										curr.orig_left = curr.options.left;
										
										curr.prepareWalkableArea();
													
										setDataPos(id);
										
									}

								}												
							}
		

							if (get_avtt_setting_value("allowTokenMeasurement")) {
									// Setup waypoint manager
									// reset measuring when a new token is picked up
									WaypointManager.cancelFadeout(true);
									if(window.previous_measured_token != self.options.id){
										window.previous_measured_token = self.options.id
										WaypointManager.clearWaypoints(false);
									}
									let tokenMidX = parseInt(self.orig_left) + Math.round(self.options.size / 2);
									let tokenMidY = parseInt(self.orig_top) + Math.round(self.options.size / 2);

									if(self.isAoe() && self.options.imgsrc.match(/aoe-shape-cone|aoe-shape-line|aoe-shape-square/gi) && (window.dragSelectedTokens.length == 1 || shiftHeld)){					
										let origin = getOrigin(self)
										tokenMidX = origin.x;
										tokenMidY = origin.y;
									}
									
									

									if(WaypointManager.numWaypoints > 0){
										WaypointManager.checkNewWaypoint(tokenMidX/window.CURRENT_SCENE_DATA.scale_factor, tokenMidY/window.CURRENT_SCENE_DATA.scale_factor)
										
									}
									window.BEGIN_MOUSEX = tokenMidX;
									window.BEGIN_MOUSEY = tokenMidY;
									if (!self.options.disableborder){
										WaypointManager.drawStyle.color = window.color ? window.color : tok[0].style["--token-border-color"];
									}else{
										WaypointManager.resetDefaultDrawStyle();
									}
									const canvas = document.getElementById("temp_overlay");
									const context = canvas.getContext("2d");
									// incase we click while on select, remove any line dashes
									context.setLineDash([])
									context.fillStyle = '#f50';
									
									WaypointManager.setCanvas(canvas);
							}
							ctxImageData = window.moveOffscreenCanvasMaskContext.getImageData(0, 0, window.moveOffscreenCanvasMaskContext.canvas.width, window.moveOffscreenCanvasMaskContext.canvas.height);
							remove_selected_token_bounding_box();
						}
						catch(e){
							showError(e);
							$(tok).trigger('mouseup');
						}
					},
					/**
					 * Dragging a token.
					 * @param {Event} event mouse event
					 * @param {Object} ui UI-object
					 */
					drag: function(event, ui) {
						try {
							event.stopPropagation();															
							// The token can be removed from the current scene (e.g. a scene switch or a remote delete) while a drag is still in progress.
							const draggedToken = window.TOKEN_OBJECTS?.[this.dataset?.id] ?? window.TOKEN_OBJECTS?.[self.options.id];
							if (draggedToken == undefined) {
								return;
							}
							let zoom = parseFloat(window.ZOOM);

							let tokenX = (ui.position.left - ((zoom - parseFloat(window.orig_zoom)) * parseFloat(self.sizeWidth()) / 2)) / zoom;
							let tokenY = (ui.position.top - ((zoom - parseFloat(window.orig_zoom)) * parseFloat(self.sizeHeight()) / 2)) / zoom;
							let tinyToken = (Math.round(parseFloat(draggedToken.options.gridSquares) * 2) / 2 < 1) || draggedToken.isAoe();

							if (should_snap_to_grid() && (window.CURRENT_SCENE_DATA.gridType == '2' || window.CURRENT_SCENE_DATA.gridType == '3')) {
								tokenX = tokenX + self.sizeWidth() / 2;
								tokenY = tokenY + self.sizeHeight() / 2;
							}

							let tokenPosition = snap_point_to_grid(tokenX, tokenY, undefined, tinyToken, self.options.size);

							if (self.walkableArea.bottom != null && self.walkableArea.right != null) {
								// need to figure out what's causing these to be null but this is a workaround for the error for now
								// Constrain token within scene
								tokenPosition.x = clamp(tokenPosition.x, self.walkableArea.left, self.walkableArea.right);
								tokenPosition.y = clamp(tokenPosition.y, self.walkableArea.top, self.walkableArea.bottom);
							}
							//we round css values to prevent sub pixel rendering which causes blurriness or stetching the token image
							ui.position = {
								left: Math.round(tokenPosition.x),
								top: Math.round(tokenPosition.y)
							};
							pendingDragState = {
								tokenPosition,
								uiPosition: ui.position,
								uiOriginalPosition: ui.originalPosition,
								zoom
							};
							if (!dragFrameRequest) {
								dragFrameRequest = requestAnimationFrame(() => {
									const currState = pendingDragState;
									pendingDragState = null;
									if (!currState) return;

									const canMove = self.setTokenDragPos(currState.tokenPosition.x, currState.tokenPosition.y, tok[0], ctxImageData);

									if (canMove) {
										window.oldTokenPosition[self.options.id] = currState.uiPosition;
									} else {
										ui.position = window.oldTokenPosition[self.options.id] != undefined
											? window.oldTokenPosition[self.options.id]
											: { left: currState.uiOriginalPosition.left / currState.zoom, top: currState.uiOriginalPosition.top / currState.zoom };
									}

								
									if (self.selected && window.dragSelectedTokens.length > 1 && !shiftHeld) {
										// if dragging on a selected token, we should move also the other selected tokens
										// try to move other tokens by the same amount
										let offsetLeft = currState.tokenPosition.x - parseFloat(self.orig_left);
										let offsetTop = currState.tokenPosition.y - parseFloat(self.orig_top);

										for (let selectedTok of window.dragSelectedTokens) {
											let id = selectedTok.getAttribute("data-id");
											if (id != self.options.id) {
												let curr = window.TOKEN_OBJECTS[id];
												let tokenX = offsetLeft + parseFloat(curr.orig_left);
												let tokenY = offsetTop + parseFloat(curr.orig_top);
												curr.setTokenDragPos(tokenX, tokenY, selectedTok, ctxImageData);
											}
										}
									}
									
									const allowTokenMeasurement = get_avtt_setting_value("allowTokenMeasurement");

									if (allowTokenMeasurement) {				
										if(self.isAoe() && self.options.imgsrc.match(/aoe-shape-cone|aoe-shape-line|aoe-shape-square/gi) && (window.dragSelectedTokens.length == 1 || shiftHeld)){					
											let origin = getOrigin(self)
											
											WaypointManager.storeWaypoint(WaypointManager.currentWaypointIndex, window.BEGIN_MOUSEX/window.CURRENT_SCENE_DATA.scale_factor, window.BEGIN_MOUSEY/window.CURRENT_SCENE_DATA.scale_factor, origin.x/window.CURRENT_SCENE_DATA.scale_factor, origin.y/window.CURRENT_SCENE_DATA.scale_factor);		
											WaypointManager.draw(origin.x/window.CURRENT_SCENE_DATA.scale_factor, origin.y/window.CURRENT_SCENE_DATA.scale_factor);	
										}
										else{
											let tokenMidX = currState.tokenPosition.x + Math.round(self.sizeWidth() / 2);
											let tokenMidY = currState.tokenPosition.y + Math.round(self.sizeHeight() / 2);

											WaypointManager.storeWaypoint(WaypointManager.currentWaypointIndex, window.BEGIN_MOUSEX/window.CURRENT_SCENE_DATA.scale_factor, window.BEGIN_MOUSEY/window.CURRENT_SCENE_DATA.scale_factor, tokenMidX/window.CURRENT_SCENE_DATA.scale_factor, tokenMidY/window.CURRENT_SCENE_DATA.scale_factor);		
											WaypointManager.draw(Math.round(currState.tokenPosition.x + (self.sizeWidth() / 2))/window.CURRENT_SCENE_DATA.scale_factor, Math.round(currState.tokenPosition.y + self.sizeHeight() + 10)/window.CURRENT_SCENE_DATA.scale_factor);
										}
									}

									if (!self.options.hidden) {
										sendTokenPositionToPeers(currState.tokenPosition.x, currState.tokenPosition.y, self.options.id, allowTokenMeasurement);
									}

									if (window.EXPERIMENTAL_SETTINGS.dragLight == true) {
										throttleLight();
									}
									dragFrameRequest = null;
								});
							}
						} catch (e) {
							showError(e);
							$(tok).trigger('mouseup');
						}
					},
					distance: 5,
				});
				$("#tokens").append(tok);
		
				if(this.options.darkness){
					let tokenClone = tok.clone();
					tokenClone.find('.token-image').replaceWith(build_aoe_token_image(this, 1))
					tokenClone.css({
						left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
						top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
						width: `calc(${this.sizeWidth()}px / var(--scene-scale))`,
						height: `calc(${this.sizeHeight()}px / var(--scene-scale))`
					})
			        tokenClone.attr('data-darkness', `darkness_${this.options.id}`);
			        tokenClone.find('.conditions').remove();
			        tokenClone.removeClass(['token', 'VTTToken']);
					tokenClone.find('.token-image>*').css('opacity', '1');
			        if($(`[data-darkness='darkness_${this.options.id}]'`).length == 0)
			        	$('#light_container').append(tokenClone);
			        redraw_drawn_light();
			    }

			    if(!this.options.id.includes('exampleToken')){
					this.update_opacity(tok, true);
			    }

				
				if(!this.options.id.includes('exampleToken') && !this.options.combatGroupToken){
					setTokenAuras(tok, this.options);
					setTokenLight(tok, this.options);
				}

				let classToClick = null;
				if(this.isLineAoe()){
					tok.draggable( "option", "handle", "[data-img], .token-drag-handle" );
					classToClick = "[data-img]"
				}
				
				if(this.options.lockRestrictDrop == undefined){
					if(this.options.restrictPlayerMove){
						this.options.lockRestrictDrop = "restrict"
					}
					if(this.options.locked){
						this.options.lockRestrictDrop = "lock"
					}
				}
				else{
					if(this.options.lockRestrictDrop == "restrict"){
						this.options.restrictPlayerMove = true;
						this.options.locked = false;
					}
					else if(this.options.lockRestrictDrop == "lock" || this.options.lockRestrictDrop == "declutter"){
						this.options.locked = true;
					}
					else if(this.options.lockRestrictDrop == "none"){
						this.options.locked = false;
						this.options.restrictPlayerMove = false;
					}
				}
				if(!this.options.id.includes('exampleToken')){
					tok.toggleClass('lockedToken', this.options.locked==true)
					tok.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
				}	
				if(this.options.locked ){
					if(window.DM && !$('#select_locked>div.ddbc-tab-options__header-heading').hasClass('ddbc-tab-options__header-heading--is-active')){		
						tok.draggable("disable");
						tok.removeClass("ui-state-disabled");
					}
				}
				if (!window.DM && this.options.restrictPlayerMove && !this.isCurrentPlayer() && this.options.share_vision != true &&  this.options.share_vision != window.myUser) {
					tok.draggable("disable");
					tok.removeClass("ui-state-disabled");
				}

				tok.on('dblclick.highlightToken', classToClick, function(e) {
					self.highlight(true); // dont scroll
					let data = {
						id: self.options.id
					};
					window.MB.sendMessage('custom/myVTT/highlight', data);
				})

				tok.on('click.selectToken', classToClick, function() {
					let parentToken = $(this).closest('.token[data-id]');
					
					if (parentToken.hasClass("pause_click")) {
						return;
					}

					let tokID = parentToken.attr('data-id');
					let groupID = parentToken.attr('data-group-id');
					let makeSelected = !(parentToken.hasClass('tokenselected'));
					if (shiftHeld == false && makeSelected) {
						deselect_all_tokens(true);
					}
					if (makeSelected == true) {
						parentToken.addClass('tokenselected');
						toggle_player_selectable(window.TOKEN_OBJECTS[tokID], parentToken)
						$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${tokID}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
					} else if(shiftHeld == true) {
						parentToken.removeClass('tokenselected');
						$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${tokID}']`).toggleClass('selected-token', false);
					}				

					window.TOKEN_OBJECTS[tokID].selected = shiftHeld == true ? makeSelected : true;

					if(window.DM){
				   		$("[id^='light_']").css('visibility', "visible");
				   	}
					draw_selected_token_bounding_box(); // update rotation bounding box
				});
				
				if(this.options.tokenStyleSelect == 'definitelyNotAToken' || this.options.underDarkness){
					tok.toggleClass('underDarkness', true);
					if($(`[data-notatoken='notatoken_${this.options.id}']`).length == 0){
						let tokenClone = tok.clone();
						tokenClone.css({
							left: parseFloat(this.options.left) / window.CURRENT_SCENE_DATA.scale_factor,
							top: parseFloat(this.options.top) / window.CURRENT_SCENE_DATA.scale_factor,
							'--token-width': `calc(${this.sizeWidth()}px / var(--scene-scale))`,
							'--token-height': `calc(${this.sizeHeight()}px / var(--scene-scale))`,
							width: `var(--token-width)`,
							height: `var(--token-height)`,
							'max-width': `var(--token-width)`,
							'max-height': `var(--token-height)`,
							'--z-index-diff': tok.css('--z-index-diff'),
							'opacity': this.options.hidden ? '0.5' : '1',
							'--hp-percentage': `${this.hpPercentage}%`,
							"--token-border-width": tokenBorderWidth,
							'border-width': tok.find('.token-image').css('border-width'),
		    				"--offsetX": tok.css('--offsetX'),
		    				"--offsetY": tok.css('--offsetY'),
							"--image-opacity": tok.css('--image-opacity'),
							"--view-box": tok.css('--view-box'),
							"--image-zoom": tok.css('--image-zoom')
						})
				        tokenClone.attr('data-notatoken', `notatoken_${this.options.id}`);
				        tokenClone.children('div:not(.base):not(.token-image):not(.hpvisualbar):not(.dead)').remove();    
				        tokenClone.toggleClass('lockedToken', this.options.locked==true)
						tokenClone.toggleClass('declutterToken', this.options.lockRestrictDrop == "declutter")
						tokenClone.attr('data-name', tok.attr('data-name'));
						tokenClone.toggleClass('hasTooltip', $(tok).hasClass('hasTooltip'));
				        $('#token_map_items').append(tokenClone);
						if (window.ON_SCREEN_TOKENS[this.options.id] == undefined)
							window.ON_SCREEN_TOKENS[this.options.id] = {};
						window.ON_SCREEN_TOKENS[this.options.id].onScreenDarknessToken = tokenClone;

						let copyImage = tokenClone.find('.token-image')
						
						
						if(!this.isAoe()){
							const imageSrc = this.options.imgsrc;
							if (imageSrc.startsWith('above-bucket-not-a-url')) {
								const fileSrc = imageSrc.replace('above-bucket-not-a-url', '');
								if (!copyImage.attr('src')?.includes(encodeURI(fileSrc))) {
									updateTokenSrc(imageSrc, copyImage, this.options.videoToken);
								}
							}
							else if (copyImage.attr('src') != parse_img(imageSrc)) {
								updateTokenSrc(parse_img(imageSrc), copyImage, this.options.videoToken);
							}
						} else{
							copyImage.replaceWith(build_aoe_token_image(this))
						}
					}	
			    }

				
			    if(window.DM)
					setTokenAudio(tok, this)
				
				if(window.EXPERIMENTAL_SETTINGS.dragLight == true)
					throttleLight();
				else
					longDebounceLightChecks();

				if (window.ON_SCREEN_TOKENS[this.options.id] == undefined)
					window.ON_SCREEN_TOKENS[this.options.id] = {};
				window.ON_SCREEN_TOKENS[this.options.id].onScreenToken = tok;
			}
			// HEALTH AURA / DEAD CROSS
			selector = "div[data-id='" + this.options.id + "']";
			let token = $("#tokens").find(selector).add(`[data-notatoken='notatoken_${this.options.id}']`);

			Promise.all([
				new Promise(() => this.build_stats(token)),
				new Promise(() => this.toggle_stats(token)),
				new Promise(() => this.update_health_aura(token)),
				new Promise(() => this.update_dead_cross(token)),
				new Promise(() => toggle_player_selectable(this, token)),
				new Promise(debounceAudioChecks),
				new Promise(() => {
					setTimeout(() =>{ 
					if (old.css("left") == this.options.left && old.css("top") == this.options.top)
						draw_selected_token_bounding_box();
					}, animationDuration)
				}),
				new Promise(() => {sync_pc_template(this)})
			]).catch((error) => {
		        showError(error, `Failed to start AboveVTT on ${window.location.href}`);
		    });  
			$(`[data-notatoken='notatoken_${this.options.id}']`).children('div:not(.base):not(.token-image):not(.hpvisualbar):not(.dead)').remove();

			callback();
			return true;
		}
		catch (e) {
			showError(e);
		}
		if(!window.CURRENT_SCENE_DATA){
			// No scene loaded!
			return;
		}
	}, 1000)
	place(animationDuration, sceneId = window.CURRENT_SCENE_DATA.id, callback=()=>{}) {
		this.throttlePlace(animationDuration, sceneId, callback);
	}

	// key: String, numberRemaining: Number; example: track_ability("1stlevel", 2) // means they have 2 1st level spell slots remaining
	track_ability(key, numberRemaining) {
		if (this.options.abilityTracker === undefined) {
			this.options.abilityTracker = {};
		}
		const asNumber = parseInt(numberRemaining);
		if (isNaN(asNumber)) {
			console.warn(`track_ability was given an invalid value to track. key: ${key}, numberRemaining: ${numberRemaining}`);
			return;
		}
		this.options.abilityTracker[key] = asNumber;
		this.sync();
	}
	// returns the stored value as a number or returns defaultValue
	get_tracked_ability(key, defaultValue) {
		if (this.options.abilityTracker === undefined) {
			return defaultValue;
		}
		let storedValue = parseInt(this.options.abilityTracker[key]);
		if (storedValue === undefined || isNaN(storedValue)) {
			return defaultValue;
		}
		return storedValue;
	}

	/**
	 * Defines how far tokens are allowed to move outside of the scene
	 */
	prepareWalkableArea() {
		// sizeOnGrid needs to be at least one grid size to work for smaller tokens
		const greaterSize = this.sizeWidth() > this.sizeHeight() ? this.sizeWidth() : this.sizeHeight()
		const scale = this.options.imageSize ? parseFloat(this.options.imageSize) : 1;
		let sizeOnGrid = {
			y: Math.max(greaterSize, window.CURRENT_SCENE_DATA.vpps),
			x: Math.max(greaterSize, window.CURRENT_SCENE_DATA.hpps)
		};

		// Shorten letiable to improve readability
		const multi = this.SCENE_MOVE_GRID_PADDING_MULTIPLIER + (this.SCENE_MOVE_GRID_PADDING_MULTIPLIER*(scale-1)/2); 
		const lineMulti = this.isLineAoe() ? 1 : 0;
		if(this.isLineAoe()){
			sizeOnGrid.x = (sizeOnGrid.x * 0.5);
		}

		this.walkableArea = {
			top:  0 - (sizeOnGrid.y * multi),
			left: 0 - (sizeOnGrid.x * multi),
			right:  parseInt(window.CURRENT_SCENE_DATA.width) * parseFloat(window.CURRENT_SCENE_DATA.scale_factor) + (sizeOnGrid.x * (multi+lineMulti-1)),  // We need to remove 1 token size because tokens are anchored in the top left
			bottom: parseInt(window.CURRENT_SCENE_DATA.height) * parseFloat(window.CURRENT_SCENE_DATA.scale_factor) + (sizeOnGrid.y * (multi-1)), // ... same as above
		};	
		if(this.isLineAoe()){
			this.walkableArea.left -= window.CURRENT_SCENE_DATA.hpps/2;
			this.walkableArea.right -= window.CURRENT_SCENE_DATA.hpps/2;
		}

	}
	
}

/**
 * disables player selection of a token when token is locked & restricted
 * @param tokenInstance token instance ofc
 * @param token jquery selected div with the class token
 */
function toggle_player_selectable(tokenInstance, token){
	if(!tokenInstance)
		return;
	const tokenImage = token?.find("img, [data-img]")
	if (tokenInstance.options.locked && !window.DM){
		tokenImage?.css("cursor","default");
		tokenImage?.css("pointer-events","none");
		token.css("pointer-events", "none");
	}
	else{
		tokenImage?.css("cursor","move");
		tokenImage?.css("pointer-events","auto");
		token.css("pointer-events", "");
	}
}


function default_options() {
	return {
		id: uuid(),
		color: random_token_color(),
		conditions: [],
		custom_conditions: [],
		hitPointInfo: {
			maximum: 0,
			current: 0,
			temp: 0
		},
		armorClass: 0,
		name: "",
		aura1: {
			feet: "0",
			color: "rgba(255, 129, 0, 0.3)"
		},
		aura2: {
			feet: "0",
			color: "rgba(255, 255, 0, 0.1)"
		},
		auraislight: true, // this is actually light/vision is enabled now.
		light1: {
			feet: "0",
			color: "rgba(255, 255, 255, 1)" 
		},
		light2: {
			feet: "0",
			color: "rgba(142, 142, 142, 1)"
		},		
		offset: {
			x:0,
			y:0
		}
	};
}

function center_of_view() {
	let centerX = (window.innerWidth/2) + window.scrollX 
	if($("#hide_rightpanel").hasClass("point-right")) {
    centerX = centerX - (get_sidebar_width() / 2);
  }
	let centerY = (window.innerHeight/2) + window.scrollY 
	return { x: centerX, y: centerY };
}

function should_snap_to_grid() {
	return (window.CURRENT_SCENE_DATA.snap == "1" && !(window.toggleSnap))
		|| ((window.CURRENT_SCENE_DATA.snap != "1") && window.toggleSnap);
}

//arrowKeys: special function
// tinytoken - only matters for hex and arrowmode
// tokenWidth only matters for hex grid
// rounddown only matters for square ( floor instead of round)
function snap_point_to_grid(mapX, mapY, forceSnap = false, tinyToken = false, tokenWidth = 0) {
	const scene = window.CURRENT_SCENE_DATA;
	//todo implement tinytoken
	let [gridWidth, gridHeight] = grid_size();
	if (tinyToken) {
		gridWidth /= 2; gridHeight /= 2;
	}
	if (forceSnap || should_snap_to_grid()) {
		if(scene.gridType == 3 || scene.gridType == 2) {
			//hex snaps to vertex if tokensize / hexsize is even
			const vertexInstead = tokenWidth && ! (Math.round(tokenWidth / Math.min(...grid_size())) % 2);
			const [cx, cy] = getCurrentClosestHex(mapX, mapY, vertexInstead);
			//later: do we want tinyToken for hex?
			return { x: cx - (tokenWidth||0)/2, y: cy - (tokenWidth||0) / 2 };
		}else{
			mapX += gridWidth/2; //we  add this otherwise it's snaping not at grid lines but grid center
			mapY += gridHeight/2;
		}

		// todo: why parseFloat here?
		const offsetx = parseFloat(scene.offsetx);
		const offsety = parseFloat(scene.offsety);

		const currentGridX = Math.floor((mapX - offsetx) / gridWidth);
		const currentGridY = Math.floor((mapY - offsety) / gridHeight);
		return {
			x: currentGridX * gridWidth + offsetx,
			y: currentGridY * gridHeight + offsety
		}
	} else {
		return { x: mapX, y: mapY };
	}
}

function convert_point_from_view_to_map(pageX, pageY, forceNoSnap = false) {
	// adjust for map zoom

	let mapX = ((pageX - window.VTTMargin) * (1.0 / window.ZOOM));
	let mapY = ((pageY - window.VTTMargin) * (1.0 / window.ZOOM));
	if (forceNoSnap === true) {
		return { x: mapX, y: mapY };
	}
	let snapped = snap_point_to_grid(mapX, mapY, forceNoSnap);

	return {
		x: snapped.x,
		y: snapped.y
	};
}

function convert_point_from_map_to_view(mapX, mapY) {
	let pageX = mapX / (1 / window.ZOOM) + window.VTTMargin;
	let pageY = mapY / (1 / window.ZOOM) + window.VTTMargin;
	return { x: pageX, y: pageY };
}
function create_update_token(options, save = true) {
  noisy_log("create_update_token");
  let self = this;
  let id = options.id;
  options.scaleCreated = window.CURRENT_SCENE_DATA.scale_factor;

  if (!(id in window.TOKEN_OBJECTS)) {
    window.TOKEN_OBJECTS[id] = new Token(options);
  } else {
    window.TOKEN_OBJECTS[id].options = options;
  }

  if(options.repositionAoe != undefined){
    window.TOKEN_OBJECTS[id].place(0);
    let origin, dx, dy;   
    origin = getOrigin(window.TOKEN_OBJECTS[id]);
    dx = origin.x - options.repositionAoe.x;
    dy = origin.y - options.repositionAoe.y;        
    options.left = `${parseFloat(options.left) - dx}px`;
    options.top = `${parseFloat(options.top) - dy}px`;
    delete options.repositionAoe;
  }
  
  window.TOKEN_OBJECTS[id].place(0);
  window.TOKEN_OBJECTS[id].sync();
  if(window.all_token_objects[id] == undefined){
    window.all_token_objects[id] = window.TOKEN_OBJECTS[id]	
  }

}

function place_token_in_center_of_view(tokenObject) {
	let center = center_of_view();
	place_token_at_view_point(tokenObject, center.x, center.y);
}

function place_token_at_view_point(tokenObject, pageX, pageY) {
	let mapPosition = convert_point_from_view_to_map(pageX, pageY);
	place_token_at_map_point(tokenObject, mapPosition.x, mapPosition.y);
}

function place_token_at_map_point(tokenObject, x, y, forcePlaceAndSize = false, animationDuration) {

	noisy_log(`attempting to place token at ${x}, ${y}; options: ${JSON.stringify(tokenObject)}`);

	if (tokenObject.id == undefined) {
		tokenObject.id = uuid();
	}
	// if this is a player token, check if the token is already on the map
	if(!forcePlaceAndSize && tokenObject.id in window.TOKEN_OBJECTS && window.TOKEN_OBJECTS[tokenObject.id].isPlayer()){
		window.TOKEN_OBJECTS[tokenObject.id].highlight();
		return;
	}

	const pc = find_pc_by_player_id(tokenObject.id, false) || {};

	let options = {
		...default_options(),
		...window.TOKEN_SETTINGS,
		...pc,
		...tokenObject,
		id: tokenObject.id // pc.id uses the DDB characterId, but we want to use the pc.sheet for player ids. So just use whatever we were given with tokenObject.id
	};
	forcePlaceAndSize = forcePlaceAndSize || 
		options.alternativeImagesCustomizations?.[options.imgsrc]?.tokenSize != undefined;

	if(window.all_token_objects[options.id] !== undefined && options.alternativeImages){
		if(!(window.all_token_objects[options.id].options.imgsrc in options.alternativeImages)){
			window.all_token_objects[options.id].options.imgsrc = options.imgsrc;
		}
		let alternativeImages = [...options.alternativeImages];
		options = $.extend(true, {}, 
			options, 
			window.all_token_objects[options.id].options,
			{alternativeImages: alternativeImages}
		);
	}

	// aoe tokens have classes instead of images
	if (typeof options.imgsrc === "string" && !options.imgsrc.startsWith("class")) {
		options.imgsrc = parse_img(options.imgsrc);
	}

	if (options.alternativeImagesCustomizations?.[options.imgsrc] != undefined){
		options = $.extend(true, {}, options, options.alternativeImagesCustomizations[options.imgsrc]);
	}

	if (options.size == undefined || forcePlaceAndSize) {
		if(forcePlaceAndSize){
			options.gridSquares = null;
		}

		if (options.gridSquares != undefined && parseFloat(options.gridSquares) != NaN){
			options.size = window.CURRENT_SCENE_DATA.hpps * parseFloat(options.gridSquares);
		}
		else if (options.tokenSize != undefined && parseFloat(options.tokenSize) != NaN) {
			// tokenSize was specified, convert it to size. tokenSize is the number of squares this token fills
			options.size = window.CURRENT_SCENE_DATA.hpps * parseFloat(options.tokenSize);
		} 
		else if (options.sizeId != undefined) {
			// sizeId was specified, convert it to size. This is used when adding from the monster pane
			if (options.sizeId == 2) {
				options.size = window.CURRENT_SCENE_DATA.hpps * 0.5;
			} else if (options.sizeId == 5) {
				options.size = window.CURRENT_SCENE_DATA.hpps * 2;
			} else if (options.sizeId == 6) {
				options.size = window.CURRENT_SCENE_DATA.hpps * 3;
			} else if (options.sizeId == 7) {
				options.size = window.CURRENT_SCENE_DATA.hpps * 4;
			} else {
				// default to small/medium size
				options.size = window.CURRENT_SCENE_DATA.hpps * 1;
			}
		} 
		else {
			// default to small/medium size
			options.size = window.CURRENT_SCENE_DATA.hpps * 1;
		}
	}


	
	options.left = `${x - options.size/2}px`;
	options.top = `${y - options.size/2}px`;
	options.scaleCreated = parseFloat(window.CURRENT_SCENE_DATA.scale_factor) ? parseFloat(window.CURRENT_SCENE_DATA.scale_factor) : 1;
	// set reasonable defaults for any global settings that aren't already set
	const setReasonableDefault = function(optionName, reasonableDefault) {
		if (options[optionName] === undefined) {
			options[optionName] = window.TOKEN_SETTINGS[optionName];
			if (options[optionName] === undefined) {
				options[optionName] = reasonableDefault;
			}
		}
	}

	token_setting_options().forEach(option => setReasonableDefault(option.name, option.defaultValue));
	// unless otherwise specified, tokens should not be hidden when they are placed
	setReasonableDefault("hidden", false);

	// place the token
	if(forcePlaceAndSize && options.id in window.TOKEN_OBJECTS){
		window.TOKEN_OBJECTS[options.id].options = options;
		window.TOKEN_OBJECTS[options.id].place_sync_persist(animationDuration);
	}
	else{
		create_update_token(options);
	}
	

	if (is_player_id(options.id)) {
		update_pc_token_rows();
	}

	
	fetch_and_cache_scene_monster_items();
	update_pc_token_rows();
}

function array_remove_index_by_value(arr, item) {
	const index = arr.findIndex(e => e.name === item);
	if (index > -1) {
	  arr.splice(index, 1)
	}
	else{
		for (let i = arr.length; i--;) {
			if (arr[i] === item) { arr.splice(i, 1); }
		}
	}
}

function is_player_id(id) {
	// player tokens have ids with a structure like "/profile/username/characters/someId"
	// monster tokens have a uuid for their id
	if (id === undefined) {
		return false;
	}
	return id.includes("/");
}

function determine_condition_item_classname(tokenIds, condition) {
	// loop through all the tokens to see if they all have the given condition active, and return the appropriate class name for that condition
	if (tokenIds === undefined || tokenIds.length === 0 || condition === undefined) {
		// we got nothing so return nothing
		return "none-active";
	}
	let conditionsAreActive = tokenIds
		.map(id => window.TOKEN_OBJECTS[id].hasCondition(condition))
		.filter(t => t !== undefined);
	let uniqueActivations = [...new Set(conditionsAreActive)];
	if (uniqueActivations.length === 0 || (uniqueActivations.length === 1 && uniqueActivations[0] === false)) {
		// nothing has this condition active
		return "none-active";
	} else if (uniqueActivations.length === 1 && uniqueActivations[0] === true) {
		// everything we were given has this condition active. If we were given a single thing, return single, else return all
		// return tokenIds.length === 1 ? "single-active active-condition" : "all-active active-condition";
		return "single-active active-condition";
	} else {
		// some, but not all of the things have this condition active
		return "some-active active-condition";
	}
}

function determine_grouped_classname(tokenIds) {
	let allGroupedStatus = tokenIds
		.map(id => window.TOKEN_OBJECTS[id].options.groupId !== undefined)
		.filter(t => t !== undefined);
	let uniqueGroupedStates = [...new Set(allGroupedStatus)];

	if (uniqueGroupedStates.length === 0 || (uniqueGroupedStates.length === 1 && uniqueGroupedStates[0] === false)) {
		// none of these tokens are hidden
		return "none-active";
	} else if (uniqueGroupedStates.length === 1 && uniqueGroupedStates[0] === true) {
		// everything we were given is hidden. If we were given a single thing, return single, else return all
		// return tokenIds.length === 1 ? "single-active active-condition" : "all-active active-condition";
		return "single-active active-condition";
	} else {
		// some, but not all of the things are hidden
		return "some-active active-condition";
	}
}

function determine_hidden_classname(tokenIds) {
	let allHiddenStates = tokenIds
		.map(id => window.TOKEN_OBJECTS[id].options.hidden === true)
		.filter(t => t !== undefined);
	let uniqueHiddenStates = [...new Set(allHiddenStates)];

	if (uniqueHiddenStates.length === 0 || (uniqueHiddenStates.length === 1 && uniqueHiddenStates[0] === false)) {
		// none of these tokens are hidden
		return "none-active";
	} else if (uniqueHiddenStates.length === 1 && uniqueHiddenStates[0] === true) {
		// everything we were given is hidden. If we were given a single thing, return single, else return all
		// return tokenIds.length === 1 ? "single-active active-condition" : "all-active active-condition";
		return "single-active active-condition";
	} else {
		// some, but not all of the things are hidden
		return "some-active active-condition";
	}
}
let contextMenuLongPressTimer;
function token_menu() {
		let initialX;
		let initialY;
		$("#tokens").on("touchstart", ".VTTToken, .door-button", function(event) {
			event.stopPropagation();
			event.preventDefault();
			initialX = event.touches[0].pageX;
			initialY = event.touches[0].pageY;
			clearTimeout(contextMenuLongPressTimer);
			contextMenuLongPressTimer = setTimeout(function() {
			    noisy_log("context_menu_flyout contextmenu event", event);
				if (window.DRAGGING || $(".pause_click").length > 0) {
					return;
				}
				if ($(event.currentTarget).hasClass("tokenselected") && window.CURRENTLY_SELECTED_TOKENS.length > 0) {
					token_context_menu_expanded(window.CURRENTLY_SELECTED_TOKENS, event);
				} else {
					token_context_menu_expanded([$(event.currentTarget).attr("data-id")], event);
				}
		    }, 1100)
		  })
		  .on('touchend', function(e) {
		  	e.stopPropagation();
			e.preventDefault();
		    clearTimeout(contextMenuLongPressTimer)
		  })
		  .on('touchmove', function(e) {
		  	e.stopPropagation();
			e.preventDefault();
			let currentY = e.touches[0].pageY;
			let currentX = e.touches[0].pageX;
		  	if(Math.abs(initialX-currentX) >= 5 || Math.abs(initialY-currentY) >= 5 ){
		  		clearTimeout(contextMenuLongPressTimer)
		  	}
		    
		  });
		$("#tokens").on("contextmenu", ".VTTToken, .door-button", function(event) {
			noisy_log("context_menu_flyout contextmenu event", event);
			event.preventDefault();
			event.stopPropagation();
			if (window.DRAGGING || $(".pause_click").length > 0) {
				clearTimeout(contextMenuLongPressTimer);
				return;
			}
			if ($(event.currentTarget).hasClass("tokenselected") && window.CURRENTLY_SELECTED_TOKENS.length > 0) {
				token_context_menu_expanded(window.CURRENTLY_SELECTED_TOKENS, event);
			} else {
				token_context_menu_expanded([$(event.currentTarget).attr("data-id")], event);
			}
		});
		return;
}

//general purpose token iterators
const forTokens = (callback, selected=false) => {
	let cnt = 0;
	for (const token of Object.values(window.TOKEN_OBJECTS)) {
		if (callback(token, token.options.id)) cnt++; 
	}
	return cnt;
}
const forSelTokens = (callback) => {
	let cnt = 0;
	for (const id of window.CURRENTLY_SELECTED_TOKENS) {
		const token = window.TOKEN_OBJECTS[id];
		if (token && callback(token, id)) cnt++; 
	}
	return cnt;
}
const forSelTokensAsync = async (callback) => {
	let cnt = 0;
	for (const id of window.CURRENTLY_SELECTED_TOKENS) {
		const token = window.TOKEN_OBJECTS[id];
		if (token && await callback(token, id)) cnt++; 
	}
	return cnt;
}

function select_all_tokens(selectOnlyDead = false) {
	const cnt = forTokens((token) => token.isSelectable() && (!selectOnlyDead || (token.hp == 0 && token.maxHp > 0)) && (token.selected = true));
	draw_selected_token_bounding_box();
	return cnt;
}

function deselect_all_tokens(ignoreVisionUpdate = false) {
	forSelTokens((token) => (token.selected = false));
	$(`.token`).toggleClass(['tokenselected', 'token-small-drag-target'], false);
	$(`:is(#combat_area, #combat_area_carousel) tr`).toggleClass('selected-token', false);
	remove_selected_token_bounding_box();
	window.CURRENTLY_SELECTED_TOKENS = [];
	if(window.SelectedTokenVision == true && $('#selected_token_vision .ddbc-tab-options__header-heading--is-active').length==0){
        window.SelectedTokenVision = false;
        if(window.DM)
            do_check_token_visibility();       
    }
	if(ignoreVisionUpdate == false){
		check_darkness_value();
	   	if(window.SelectedTokenVision == true && $('#selected_token_vision .ddbc-tab-options__header-heading--is-active').length==0){
	   		window.SelectedTokenVision = false;
	   	}	  
		throttleLight();
  	}

}

function token_health_aura(hpPercentage, auraType) {
	const percentToCSSColor = function(p) {
		if(p > 100) return "rgb(0 0 255 / 60%)";
		if(p > 99) p = 99;
		const r = p < 50 ? 255 : Math.floor(255 * ((50 - p % 50) / 50));
		const g = p < 50 ? Math.floor(255 * (p / 50)) : 255;
		return `rgb(${r} ${g} 0 / 100%)`;
	};
	return (auraType && auraType.startsWith('aura-bloodied-')) ? ((hpPercentage > parseInt(auraType.split('-')[2])) ? "rgb(0 0 0 / 0%)" : "rgb(255 0 0 / 100%)") : percentToCSSColor(hpPercentage);
}

function setTokenAudio(tokenOnMap, token){
	if(token.options.audioChannel){
		let audioId = token.options.audioChannel?.audioId != undefined ? token.options.audioChannel.audioId : uuid();

		if(window.MIXER.state().channels[audioId] == undefined ){
			if(window.TokenAudioLevels == undefined){
				window.TokenAudioLevels = {}
			}
			window.TokenAudioLevels[audioId] = 0;
			window.MIXER.addChannel(token.options.audioChannel, audioId);
		}
		
	}
}

function checkAudioVolume(){
	if(window.LOADING){
		return;
	}
	let audioTokens = $('.audio-token');
	let tokensToCheck = [];
	if(window.TokenAudioLevels === undefined){
		window.TokenAudioLevels ={}
	}
	

	if(window.DM || window.SelectedTokenVision == true){
		let selectedTokens = $('.tokenselected');
		for(let i=0; i<selectedTokens.length; i++){
			tokensToCheck.push($(selectedTokens[i]).attr('data-id'))
		}
	}else{
		let playerTokenId = $(`#tokens .token[data-id*='${window.PLAYER_ID}']`).attr("data-id");
		for(let tokenId in window.TOKEN_OBJECTS){
			if (tokenId.includes(window.PLAYER_ID) || window.TOKEN_OBJECTS[tokenId].options.player_owned == true || window.TOKEN_OBJECTS[tokenId].options.share_vision == true || window.TOKEN_OBJECTS[tokenId].options.share_vision == window.myUser || (window.TOKEN_OBJECTS[tokenId].options.share_vision && is_spectator_page()) || (playerTokenId == undefined && window.TOKEN_OBJECTS[tokenId].options.itemType == 'pc'))
		  		tokensToCheck.push(tokenId)
		}
	}

	for(let i=0; i< audioTokens.length; i++){
		let calcVolume = 0;
		let currAudioToken = window.TOKEN_OBJECTS[$(audioTokens[i]).attr('data-id')];
		let attenuate = currAudioToken.options.audioChannel.attenuate;
		let wallsBlocked = currAudioToken.options.audioChannel.wallsBlocked;
		let range = currAudioToken.options.audioChannel.range/parseFloat(window.CURRENT_SCENE_DATA.fpsq) * parseFloat(window.CURRENT_SCENE_DATA.hpps);
		const audioPolygon = currAudioToken.options.audioChannel.audioArea;
		const audioPolygonOrigScale = currAudioToken.options.audioChannel.audioAreaOrigScale;

		let currAudioPosition ={
			x: parseInt(currAudioToken.options.left) + currAudioToken.sizeWidth()/2,
			y: parseInt(currAudioToken.options.top) + currAudioToken.sizeHeight()/2
		}
		for(let checkedTokenId=0; checkedTokenId<tokensToCheck.length; checkedTokenId++){
			const tokenId = tokensToCheck[checkedTokenId];
			const checkedToken = window.TOKEN_OBJECTS[tokenId];	

			

			const tokenMovePolygon = getTokenVision(tokenId).move
			const audioCanvas = new OffscreenCanvas($("#raycastingCanvas").width(), $("#raycastingCanvas").height());
			const audioCanvasCtx = audioCanvas.getContext('2d');
			
			if(audioPolygon != undefined){
				drawPolygon(audioCanvasCtx, audioPolygon, 'rgba(255, 255, 255, 1)', true, undefined, undefined, undefined, audioPolygonOrigScale);
				if(wallsBlocked){
					audioCanvasCtx.globalCompositeOperation = "destination-in";
					drawPolygon(audioCanvasCtx, tokenMovePolygon, 'rgba(255, 255, 255, 1)', true);
					audioCanvasCtx.globalCompositeOperation = "source-over";
				}
			} else if(tokenMovePolygon != undefined){
				drawPolygon(audioCanvasCtx, tokenMovePolygon, 'rgba(255, 255, 255, 1)', true); 	
			}

			let checkedTokenPosition ={
				x: parseInt(checkedToken.options.left) + checkedToken.sizeWidth()/2,
				y: parseInt(checkedToken.options.top) + checkedToken.sizeHeight()/2
			}


		  	let dx = checkedTokenPosition.x - currAudioPosition.x,
		      	dy = checkedTokenPosition.y - currAudioPosition.y;
		    let distanceApart = Math.sqrt(dx * dx + dy * dy) 
		 	let inRange =  distanceApart <= range;


		 	let tempCalcVolume = (attenuate && inRange) ? ((range-distanceApart)/range) : (inRange || (!attenuate && audioPolygon != undefined)) ? 1 : 0
	 	 
	 	 	let setAudio;
	 	 	if(audioPolygon != undefined){
	 	 		setAudio = is_token_in_raycasting_context(tokenId, audioCanvasCtx) && (!wallsBlocked || (tokenMovePolygon != undefined && is_token_in_raycasting_context($(audioTokens[i]).attr('data-id'), audioCanvasCtx)));
		 	} else if(tokenMovePolygon != undefined){
				setAudio = (inRange && !wallsBlocked) || (inRange && wallsBlocked && tokenMovePolygon != undefined && is_token_in_raycasting_context($(audioTokens[i]).attr('data-id'), audioCanvasCtx))
		 	}
			if(setAudio){
			//set volume to calculated volume
				calcVolume = (tempCalcVolume > calcVolume) ? tempCalcVolume : calcVolume
			}			
		}

		let audioId = currAudioToken.options.audioChannel.audioId;
		window.TokenAudioLevels[audioId] = calcVolume
		
		if(tokensToCheck.length == 0){
			window.TokenAudioLevels[audioId] = 0;
			//set volume to 0
		}
		let audioInMixer = window.MIXER.state().channels[audioId];
		window.MIXER._players[audioId].volume  = (window.TokenAudioLevels != undefined) ? window.TokenAudioLevels[audioId] != undefined ? window.MIXER.volume * audioInMixer.volume * window.TokenAudioLevels[audioId] : window.MIXER.volume * audioInMixer.volume : window.MIXER.volume * audioInMixer.volume;             
		
	}
	
}

function setAudioAura (token, options){
		
	const auraRadius = parseFloat(options.audioChannel.range) / parseFloat(window.CURRENT_SCENE_DATA.fpsq) * window.CURRENT_SCENE_DATA.hpps;
		const auraBg = `radial-gradient(transparent ${auraRadius+(parseInt(options.size)/2)-4}px, #fff ${auraRadius+(parseInt(options.size)/2)-4}px ${auraRadius+(parseInt(options.size)/2)}px);`;
		const totalSize = parseInt(options.size) + (2 * auraRadius);
		const absPosOffset = (options.size - totalSize) / 2;
		const auraStyles = `width:${totalSize}px;
							height:${totalSize}px;
							left:${absPosOffset}px;
							top:${absPosOffset}px;
							background-image:${auraBg};
							filter: drop-shadow(2px 4px 0px black)
							`;

		token.find('.audio-radius').attr('style', auraStyles)
}


function setTokenAuras (token, options) {
	if (!options.aura1 || options.id.includes('exampleToken')) return;
	const tokenId = options.id.replaceAll("/", "").replaceAll('.', '');
	let existingAura = token.parent().parent().find("#aura_" + tokenId);
	const innerAuraSize = !isNaN(parseFloat(options.aura1.feet)) ? (parseFloat(options.aura1.feet) / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor  : 0;
	const outerAuraSize = !isNaN(parseFloat(options.aura2.feet)) ? (parseFloat(options.aura2.feet) / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor  : 0;
	if ((innerAuraSize > 0 || outerAuraSize > 0) && options.auraVisible) {
		// use sizeWidth and sizeHeight???
		
		const auraRadius = innerAuraSize ? (innerAuraSize + (options.size/window.CURRENT_SCENE_DATA.scale_factor / 2)) : 0;
		const totalAura = auraRadius + outerAuraSize + (innerAuraSize ? 0 : (options.size/window.CURRENT_SCENE_DATA.scale_factor / 2));
		const auraBg = `radial-gradient(${innerAuraSize == 0 ? 'transparent' : options.aura1.color} ${auraRadius}px, ${outerAuraSize == 0 ? 'transparent' : options.aura2.color} ${auraRadius}px ${totalAura}px);`;
		const totalSize = (2 * totalAura);
		const absPosOffset = (options.size/window.CURRENT_SCENE_DATA.scale_factor - totalSize) / 2;
		
		const showAura = (existingAura.length > 0) ? existingAura.css('display') : '';
		
		const color1Values = options.aura1.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(0, 3).join();
		const color2Values = options.aura2.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(0, 3).join();
		const opacity1Value = options.aura1.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(3, 1);
		const opacity2Value = options.aura2.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(3, 1);
		
		

		const auraStyles = `width:${totalSize}px;
							height:${totalSize}px;
							left:${absPosOffset}px;
							top:${absPosOffset}px;
							background-image:${auraBg};
							left:${parseFloat(options.left.replace('px', ''))/window.CURRENT_SCENE_DATA.scale_factor + absPosOffset}px;
							top:${parseFloat(options.top.replace('px', ''))/window.CURRENT_SCENE_DATA.scale_factor + absPosOffset}px;
							display:${showAura};
							--color1: ${color1Values};
							--color2: ${color2Values};	
							--opacity1: ${innerAuraSize == 0 ? 0 : opacity1Value};
							--opacity2: ${outerAuraSize == 0 ? 0 : opacity2Value};
							--gradient: ${auraBg};
							--animation-width: ${totalSize < 150 ? `${totalSize * 3}px, ${totalSize * 3}px` : `cover`};
							--radius1: ${auraRadius}px;
							--radius2: ${totalAura}px;
							--rotation: ${options.rotation}deg;
							`;
		if (existingAura.length > 0) {
			existingAura.attr("style", auraStyles);	
		} else {
			existingAura = $(`<div class='aura-element' id="aura_${tokenId}" data-id='${token.attr("data-id")}' style='${auraStyles}' />`);
			existingAura.contextmenu(function(){return false;});
			$("#scene_map_container").prepend(existingAura);
		}
		if(window.DM){
			options.hidden ? existingAura.css("opacity", 0.5)
			: existingAura.css("opacity", 1)
		}
		else{
			(options.hidden || (options.hideaura && !token.attr("data-id").includes(window.PLAYER_ID)) || showAura == 'none' || token.hasClass('notVisible')) ? existingAura.toggleClass('notVisible', true)
				: existingAura.toggleClass('notVisible', false);
		}
	
		if (window.ON_SCREEN_TOKENS[options.id] == undefined)
			window.ON_SCREEN_TOKENS[options.id] = {};
		window.ON_SCREEN_TOKENS[options.id].onScreenAura = existingAura; 
		if(options.animation?.aura && options.animation?.aura != 'none'){
			if(options.animation.customAuraMask != undefined){
				if(options.animation.customAuraRotate == true){
					existingAura.attr('data-animation', 'aurafx-rotate')
					if (options.animation.customAuraRpm) {
						existingAura.css('--custom-rotate-rpm', `${60/options.animation.customAuraRpm}s`)
					}
				}
				else{
					existingAura.attr('data-animation', '')
				}
				existingAura.attr('data-custom-animation', 'true')

				existingAura.css('--custom-mask-image', `url('${parse_img(options.animation.customAuraMask)}')`)
				if (options.animation.customAuraMask?.includes('above-bucket-not-a-url')){
					setAvttFilePickerCssVar({
						var: '--custom-mask-image', 
						target: existingAura,
						url: options.animation.customAuraMask
					})
				}
			}
			else{
				existingAura.attr('data-animation', options.animation.aura)
			}				
		}
		else{
			existingAura.removeAttr('data-animation')
		}
		existingAura.toggleClass('square-aura-element', options.squareAura == true);
	} else {
		existingAura.remove();
	}
}

function setTokenLight (token, options) {
	let playerTokenId = $(`.token[data-id*='${window.PLAYER_ID}']`).attr("data-id");
	const playerNoVision = options.id != playerTokenId && options.share_vision != true && options.share_vision != window.myUser && !(options.share_vision && is_spectator_page())
	const playerNoTokenIsPc = playerTokenId == undefined && options.itemType == 'pc'
	const zeroLight = (options.light1?.feet == 0 && options.light2?.feet == 0) || (!options.light1?.feet && !options.light2?.feet)
	const zeroVision = (options.vision?.feet == 0 || !options.vision?.feet) && (options.devilsight?.feet == 0 || !options.devilsight?.feet)&& (options.truesight?.feet == 0 || !options.truesight?.feet);
	const tokenGrandparent = token.parent().parent();
	if ((window.DM && zeroLight && zeroVision) || 
			(!window.DM && playerNoVision && !playerNoTokenIsPc && zeroLight) || 
			window.CURRENT_SCENE_DATA.disableSceneVision == true || 
			options.id.includes('exampleToken')) {
		tokenGrandparent.find(`.aura-element-container-clip[id='${options.id}']`).parent().remove();
		return;
	} 
	const innerlightSize = options.light1.feet != undefined ? (options.light1.feet / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor  : 0;
	const outerlightSize = options.light2.feet != undefined ? (options.light2.feet / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor  : 0;
	const visionSize = options.vision.feet != undefined ? (options.vision.feet / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor  : 0;
	const devilsightSize = options.devilsight?.feet != undefined ? (options.devilsight.feet / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor : 0;
	const truesightSize = options.truesight?.feet != undefined ? (options.truesight.feet / parseFloat(window.CURRENT_SCENE_DATA.fpsq)) * window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor : 0;
	
	const tokenId = options.id.replaceAll("/", "").replaceAll('.', '');
	let tokenVisionLightContainer = tokenGrandparent.find(".aura-element-container-clip[id='" + options.id +"']");
	if (options.auraislight) {

		const isDoor = options.type == 'door';

		const optionsSize = isDoor ? 0 : parseFloat(options.size)/window.CURRENT_SCENE_DATA.scale_factor
		let optionsLeft = isDoor ? (parseFloat(options.left.replace('px', ''))+25)/window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion : parseFloat(options.left.replace('px', ''))/window.CURRENT_SCENE_DATA.scale_factor
		let optionsTop  = isDoor ? (parseFloat(options.top.replace('px', ''))+25)/window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion : parseFloat(options.top.replace('px', ''))/window.CURRENT_SCENE_DATA.scale_factor
		
	
		if(isDoor){
			const doorButton = $(`.door-button[data-id='${options.id}']`);
			if(doorButton.length>0){
				const x1 = doorButton.attr('data-x1');
				const x2 = doorButton.attr('data-x2');
				const y1 = doorButton.attr('data-y1');
				const y2 = doorButton.attr('data-y2');
				const doors = window.DRAWINGS.filter(d => (d[1] == "wall" && d[3] == x1 && d[4] == y1 && d[5] == x2 && d[6] == y2))  
	            const doorScale = doors[0][8];
	            optionsLeft = optionsLeft/(doorScale/window.CURRENT_SCENE_DATA.scale_factor);
				optionsTop = optionsTop/(doorScale/window.CURRENT_SCENE_DATA.scale_factor);
			}	
			else{
				console.warn('Door light attempted to be placed before door button')
				return;
			}
		}

		// use sizeWidth and sizeHeight???
		
		const lightRadius = innerlightSize ? (innerlightSize + (optionsSize / 2)) : 0;
		const totallight = innerlightSize ? lightRadius + outerlightSize : outerlightSize ? outerlightSize + (optionsSize / 2) : 0;
		const lightBg = `radial-gradient(${innerlightSize == 0 ? 'transparent' : (options.light1.daylight ? 'var(--daylight-color)' : options.light1.color)} ${lightRadius}px, ${outerlightSize == 0 ? 'transparent' : (options.light2.daylight ? 'var(--daylight-color)' : options.light2.color)} ${lightRadius}px ${totallight}px);`;
		const totalSize = (totallight == 0) ? 0 : (2 * totallight);
		const absPosOffset = (optionsSize - totalSize) / 2;
		
		const color1Values = options?.light1?.color ? options.light1.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(0, 3).join() : '255, 255, 255';
		const color2Values = options?.light2?.color ? options.light2.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(0, 3).join() : '142, 142, 142';
		const daylightValues = window.CURRENT_SCENE_DATA?.daylight ? window.CURRENT_SCENE_DATA.daylight.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(0, 3).join() : '255, 255, 255';
		const opacity1Value = options?.light1?.color ? options.light1.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(3, 1) : 1;
		const opacity2Value = options?.light2?.color ? options.light2.color.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(3, 1) : 1;
		const daylightOpacityValue = window.CURRENT_SCENE_DATA?.daylight ? window.CURRENT_SCENE_DATA.daylight.replace(/[a-zA-Z\(\)\s]/g, '').split(',').splice(3, 1) : 1;

		let clippath = window.lineOfSightPolygons?.[options.id]?.wallClippath !== undefined ? `polygon(${window.lineOfSightPolygons[options.id].wallClippath})` : undefined;
		let devilsightClip = window.lineOfSightPolygons?.[options.id]?.wallDevilsightClip !== undefined ? `polygon(${window.lineOfSightPolygons[options.id].wallDevilsightClip})` : undefined;
		const lightClippath = clippath;
		
		const lightStyles = `width:${totalSize }px;
							height:${totalSize }px;
							background-image:${lightBg};
							left:${optionsLeft + absPosOffset}px;
							top:${optionsTop+ absPosOffset}px;
							--color1: ${options.light1.daylight ? daylightValues : color1Values};
							--color2: ${options.light2.daylight ? daylightValues : color2Values};
							--opacity1: ${innerlightSize == 0 ? 0 : (options.light1.daylight ? daylightOpacityValue : opacity1Value)};
							--opacity2: ${outerlightSize == 0 ? 0 : (options.light2.daylight ? daylightOpacityValue : opacity2Value)};
							--gradient: ${lightBg};
							--animation-width: ${totalSize < 150 ? `${totalSize * 3}px, ${totalSize * 3}px` : `cover`};
							--radius1: ${lightRadius}px;
							--radius2: ${totallight}px;
							--rotation: ${options.rotation}deg;
							`;

		

		const visionRadius = visionSize ? (visionSize + (optionsSize / 2)) : 0;
		const visionBg = `radial-gradient(${options.vision?.color ?? `rgba(142, 142, 142, 1)`} ${visionRadius}px, #00000000 ${visionRadius}px)`;
		const totalVisionSize = optionsSize + (2 * visionSize);
		const visionAbsPosOffset = (optionsSize - totalVisionSize) / 2;
		const visionStyles = `width:${totalVisionSize }px;
							height:${totalVisionSize }px;
							left:${visionAbsPosOffset}px;
							top:${visionAbsPosOffset}px;
							background-image:${visionBg};
							left:${optionsLeft + visionAbsPosOffset}px;
							top:${optionsTop + visionAbsPosOffset}px;
							--vision-radius: ${visionRadius}px;
							--vision-color: ${options.vision.color};
							--rotation: ${options.rotation}deg;
							`;
		
		const devilsightRadius = devilsightSize ? (devilsightSize + (optionsSize / 2)) : 0;
	
		const devilsightBg = `radial-gradient(${options.devilsight?.color ?? `rgba(142, 142, 142, 1)`} ${devilsightRadius}px, #00000000 ${devilsightRadius}px)`;
		const totalDevilsightSize = optionsSize + (2 * devilsightSize);
		const devilsightAbsPosOffset = (optionsSize - totalDevilsightSize) / 2;
		const devilsightStyles = `width:${totalDevilsightSize }px;
							height:${totalDevilsightSize}px;
							left:${devilsightAbsPosOffset}px;
							top:${devilsightAbsPosOffset}px;
							background-image:${devilsightBg};
							left:${optionsLeft + devilsightAbsPosOffset}px;
							top:${optionsTop + devilsightAbsPosOffset}px;
							--vision-radius: ${devilsightRadius}px;
							--vision-color: ${options.devilsight.color};
							--rotation: ${options.rotation}deg;
							`;
		
		const truesightRadius = truesightSize ? (truesightSize + (optionsSize / 2)) : 0;
		const truesightBg = `radial-gradient(${options.truesight?.color ?? `rgba(142, 142, 142, 1)`} ${truesightRadius}px, #00000000 ${truesightRadius}px)`;
		const totaltruesightSize = optionsSize + (2 * truesightSize);
		const truesightAbsPosOffset = (optionsSize - totaltruesightSize) / 2;
		const truesightStyles = `width:${totaltruesightSize }px;
							height:${totaltruesightSize }px;
							left:${truesightAbsPosOffset}px;
							top:${truesightAbsPosOffset}px;
							background-image:${truesightBg};
							left:${optionsLeft + truesightAbsPosOffset}px;
							top:${optionsTop + truesightAbsPosOffset}px;
							--vision-radius: ${truesightRadius}px;
							--vision-color: ${options.truesight.color};
							--rotation: ${options.rotation}deg;
							`;

	

		tokenGrandparent.find(".aura-element-container-clip[id='" + options.id+"']").parent().remove();


		const lightElement = $(`
			<div class='aura-clip-container'>
				<div class='aura-element-container-clip light' style='clip-path: ${lightClippath};' id='${options.id}'>
					<div class='aura-element ${options.squareLight ? 'square-aura-element' : ''}' id="light_${tokenId}" data-id='${options.id}' style='${lightStyles}'></div>
				</div>
				

			</div>
			<div class='aura-clip-container vision'>
				<div class='aura-element-container-clip vision darkvision' style='clip-path: ${clippath};' id='${options.id}'>
					<div class='aura-element darkvision ${options.squareLight ? 'square-aura-element' : ''}' id="vision_${tokenId}" data-id='${options.id}' style='${visionStyles}'></div>
				</div>
			</div>
			${parseInt(options.devilsight.feet) > 0 ? `
				<div class='aura-clip-container devilsight vision'>
					<div class='aura-element-container-clip vision devilsight' style='clip-path: ${devilsightClip};' id='${options.id}'>
						<div class='aura-element devilsight ${options.squareLight ? 'square-aura-element' : ''}' id="vision_devilsight_${tokenId}" data-id='${options.id}' style='${devilsightStyles}'></div>
					</div>
				</div>` : ""
			}
			${parseInt(options.truesight.feet) > 0 ? `<div class='aura-clip-container truesight vision'>
				<div class='aura-element-container-clip vision truesight' style='clip-path: ${devilsightClip};' id='${options.id}'>
					<div class='aura-element truesight ${options.squareLight ? 'square-aura-element' : ''}' id="vision_truesight_${tokenId}" data-id='${options.id}' style='${truesightStyles}'></div>
					</div>
				</div>` : ""
			}
		`) 
		

		$("#light_container").prepend(lightElement);
		if(clippath == undefined){
			debounceLightChecks();
		}
		
	
		tokenVisionLightContainer = tokenGrandparent.find(".aura-element-container-clip[id='" + options.id +"']");
		if(options.animation?.light && options.animation?.light != 'none'){

			if(options.animation.customLightMask != undefined){
				if(options.animation.customLightRotate == true){
					tokenVisionLightContainer.attr('data-animation', 'aurafx-rotate')
					if(options.animation.customLightRpm){
						tokenVisionLightContainer.css('--custom-rotate-rpm', `${60/options.animation.customLightRpm}s`)
					}
				}
				else{
					tokenVisionLightContainer.attr('data-animation', '')
				}
				if(options.animation.customLightDarkvision != undefined){
					tokenVisionLightContainer.toggleClass('darkvision-animation', options.animation.customLightDarkvision)
				}
				tokenVisionLightContainer.attr('data-custom-animation', 'true')
				tokenVisionLightContainer.css('--custom-mask-image', `url('${parse_img(options.animation.customLightMask)}')`)
				if(options.animation.customLightMask?.includes('above-bucket-not-a-url')){
					setAvttFilePickerCssVar({
						var: '--custom-mask-image',
						target: tokenVisionLightContainer,
						url: options.animation.customLightMask
					})
				}
			}
			else{
				tokenVisionLightContainer.attr('data-animation', options.animation.light)
			}
			
		}
		else{
			tokenVisionLightContainer.removeAttr('data-animation')
		}
		if(window.DM){
			(options.hidden && options.reveal_light == 'never') ? tokenVisionLightContainer.find('[id^="vision_"]').css("opacity", 0.5)
			: tokenVisionLightContainer.find('[id^="vision_"]').css("opacity", 1)
		}
		else{
			options.hidden ? tokenVisionLightContainer.find('[id^="vision_"]').hide()
						: tokenVisionLightContainer.find('[id^="vision_"]').show()
		}
		if(totalSize > 0){
			tokenGrandparent.find("#light_" + tokenId).show()		
		}
		else{
			tokenGrandparent.find("#light_" + tokenId).hide()
		}
		tokenGrandparent.find("#light_" + tokenId).toggleClass("islight", true);
	} else {
		tokenVisionLightContainer.parent().remove();
	}
	

	tokenVisionLightContainer = tokenGrandparent.find(".aura-element-container-clip[id='" + options.id +"']");
		
	updateTokenConeClips(options);
	if (!window.DM && playerNoVision){
		tokenVisionLightContainer.find('[id^="vision_"]').toggleClass("notVisible", true);
	}		
	if (!window.DM && playerNoTokenIsPc){
		tokenVisionLightContainer.find('[id^="vision_"]').toggleClass("notVisible", false);
	}	
		


	if(options.type == 'door' && $(`.door-button[data-id='${options.id}']`).hasClass('closed') && $(`.door-button[data-id='${options.id}'] :is(.door, .curtain)`).length > 0){
		tokenVisionLightContainer.css("display", "none")
	}
	else if(options.type == 'door'){
		tokenVisionLightContainer.css("display", "")
	}

}

function setTokenBase(token, options) {
	if(options.imgsrc?.startsWith("class"))
		return;
	token.find(`.base`).remove();
	let base = $(`<div class='base'></div>`);


	if(options.size < 150){
		base.toggleClass("large-or-smaller-base", true);
	}
	else{
		base.toggleClass("large-or-smaller-base", false);
	}

	if (options.tokenStyleSelect === "virtualMiniCircle") {
		base.toggleClass('square', false);
		base.toggleClass('circle', true);
	}
	if (options.tokenStyleSelect === "virtualMiniSquare"){
		base.toggleClass('square', true);
		base.toggleClass('circle', false);
	}
	if (options.tokenStyleSelect !== "noConstraint") {
		token.children(".token-image").toggleClass("freeform", false);
		token.toggleClass("freeform", false);
	}

	if (options.tokenStyleSelect !== "inPersonMini") {
		token.toggleClass("inPersonMini", false);
	}

	if (options.tokenStyleSelect === "circle") {
		//Circle
		options.square = false;
		options.legacyaspectratio = true;
		token.children(".token-image").css("border-radius", "50%")
		token.children(".token-image").removeClass("preserve-aspect-ratio");
		token.toggleClass("square", false);
	}
	else if(options.tokenStyleSelect === "square"){
		//Square
		options.square = true;
		options.legacyaspectratio = true;
		token.children(".token-image").css("border-radius", "0");
		token.children(".token-image").removeClass("preserve-aspect-ratio");
		token.toggleClass("square", true);
	}
	else if(options.tokenStyleSelect === "noConstraint" || options.tokenStyleSelect === "definitelyNotAToken" || options.tokenStyleSelect === "labelToken" || options.tokenStyleSelect === "roof") {
		//Freeform
		options.square = true;
		options.legacyaspectratio = false;
		if(options.tokenStyleSelect === "definitelyNotAToken" || options.tokenStyleSelect === "labelToken" || options.tokenStyleSelect === "roof"){
			options.disablestat = true;
			options.disableborder = true;
			options.disableaura = true;
			options.enablepercenthpbar = false;
			if(options.tokenStyleSelect === "definitelyNotAToken"){
				token.toggleClass('definitelyNotAToken', true);
				options.underDarkness = true;
			}
			else if(options.tokenStyleSelect === "labelToken"){
				token.toggleClass('labelToken', true);
				options.revealname = true;
				options.alwaysshowname = true;
			} else if(options.tokenStyleSelect === "roof"){
				options.underDarkness = false;
				token.toggleClass('roof', true);
			}
		}

		token.children(".token-image").css("border-radius", "0");
		token.children(".token-image").addClass("preserve-aspect-ratio");
		token.children(".token-image").toggleClass("freeform", true);
		token.toggleClass("freeform", true);
	}
	else if(options.tokenStyleSelect === "virtualMiniCircle"){
		token.prepend(base);
		//Virtual Mini Circle
		options.square = true;
		options.legacyaspectratio = false;
		token.children(".token-image").css("border-radius", "0");
		token.children(".token-image").addClass("preserve-aspect-ratio");
	}
	else if(options.tokenStyleSelect === "virtualMiniSquare"){
		token.prepend(base);
		//Virtual Mini Square
		options.square = true;
		options.legacyaspectratio = false;
		token.children(".token-image").css("border-radius", "0");
		token.children(".token-image").addClass("preserve-aspect-ratio");
	}
	else if (options.tokenStyleSelect === "inPersonMini") {
		options.square = false;
		options.legacyaspectratio = true;
		token.children(".token-image").css("border-radius", "50%")
		token.children(".token-image").removeClass("preserve-aspect-ratio");
		token.toggleClass("square", false);
		token.toggleClass("inPersonMini", true);
	}

	token.toggleClass('labelToken', (options.tokenStyleSelect == 'labelToken' || options.alwaysshowname == true ));


	if(options.tokenStyleSelect != 'definitelyNotAToken'){
		token.toggleClass('definitelyNotAToken', false);
	}

	if(options.tokenStyleSelect === "virtualMiniCircle" || options.tokenStyleSelect === "virtualMiniSquare"){
		if(options.disableborder == true){
			base.toggleClass("noborder", true);
		}
		else{
			base.toggleClass("noborder", false);
		}

		if(options.disableaura == true){
			base.toggleClass("nohpaura", true);
		}
		else{
			base.toggleClass("nohpaura", false);
		}
		token.toggleClass("hasbase", true);
	}
	else{
		token.toggleClass("hasbase", false);
	}


	base.toggleClass("border-color-base", false);
	base.toggleClass("grass-base", false);
	base.toggleClass("rock-base", false);
	base.toggleClass("tile-base", false);
	base.toggleClass("sand-base", false);
	base.toggleClass("water-base", false);


	if(options.tokenBaseStyleSelect === "border-color"){
		base.toggleClass("border-color-base", true);
	}
	else if(options.tokenBaseStyleSelect === "grass"){
		base.toggleClass("grass-base", true);
	}
	else if(options.tokenBaseStyleSelect === "tile"){
		base.toggleClass("tile-base", true);
	}
	else if(options.tokenBaseStyleSelect === "sand"){
		base.toggleClass("sand-base", true);
	}
	else if(options.tokenBaseStyleSelect === "rock"){
		base.toggleClass("rock-base", true);
	}
	else if(options.tokenBaseStyleSelect === "water"){
		base.toggleClass("water-base", true);
	}

}



// deprecated, but still required for migrations
function load_custom_monster_image_mapping() {
	window.CUSTOM_TOKEN_IMAGE_MAP = {};
	let customMappingData = localStorage.getItem('CustomDefaultTokenMapping');
	if(customMappingData != null) {
		window.CUSTOM_TOKEN_IMAGE_MAP = $.parseJSON(customMappingData);
	}
}

// deprecated, but still required for migrations
function save_custom_monster_image_mapping() {
	let customMappingData = JSON.stringify(window.CUSTOM_TOKEN_IMAGE_MAP);
	localStorage.setItem("CustomDefaultTokenMapping", customMappingData);
	// The JSON structure for CUSTOM_TOKEN_IMAGE_MAP looks like this { 17100: [ "some.url.com/img1.png", "some.url.com/img2.png" ] }	
}

function copy_to_clipboard(text) {
	let $temp = $("<textarea>");
	$("body").append($temp);
	$temp.val(text).select();
	document.execCommand("copy");
	$temp.remove();
}

const radToDeg = 180 / Math.PI;

/// Returns result in degrees
function rotation_towards_cursor(token, mousex, mousey, largerSnapAngle) {
	const tokenCenterX = parseFloat(token.options.left) + (token.sizeWidth() / 2);
	const tokenCenterY = parseFloat(token.options.top) + (token.sizeHeight() / 2);
	return rotation_towards_cursor_from_point(tokenCenterX, tokenCenterY, mousex, mousey, largerSnapAngle);
}
function rotation_towards_cursor_from_point(pointX, pointY, mousex, mousey, largerSnapAngle) {
	const target = Math.atan2(mousey - pointY, mousex - pointX) + Math.PI * 3 / 2; // down = 0
	const degrees = target * radToDeg;
	const snap = (largerSnapAngle == true) ? 
					['3', '2'].includes(window.CURRENT_SCENE_DATA.gridType) ? 
						30 : 
						45 : 
					1;
	return (Math.round(degrees / snap) * snap + 360.0) % 360.0;
}
/// rotates all selected tokens to the specified newRotation
function rotate_selected_tokens(newRotation, persist = false) {
	if ($("#select-button").hasClass("button-enabled") || !window.DM) { // players don't have a select tool
		forSelTokens((token) => {
			token.rotate(newRotation);
			if (persist) {
				token.place_sync_persist();
			}
		});
		return false;
	}
}


const debounceDrawSelectedToken = mydebounce(() => {
		do_draw_selected_token_bounding_box();
	}, 100);



function draw_selected_token_bounding_box(){
	debounceDrawSelectedToken();
}

//used by draggable/map_drag and keypress handler
// returns center - point
function grouprotate_create() {
	function rotate_eligible() {
		const token = window.TOKEN_OBJECTS[$(this).data('id')];
		const selectedGroupToken = token.options.groupId && $(`.tokenselected[data-group-id="${token.options.groupId}"]:not(.ui-draggable-disabled)`).length > 0
		return !token.isPlayerLocked() && !token.isDMLocked() || selectedGroupToken
	}
	let furthest_coord = {}
	$('.tokenselected').filter(rotate_eligible).wrap(`<div class="grouprotate"></div>`);
	const groupRotate = $('.grouprotate');
	groupRotate.find('.declutterToken').removeClass('declutterToken');
	const hiddenTokens = groupRotate.find('.tokenselected[style*=" display: none;"]');
	// set hidden tokens to visibility hidden instead of display none so that we can calculate position if needed
	hiddenTokens.add(hiddenTokens.find('*')).css({
		display: '',
		visibility: 'hidden'
	});
	forSelTokens((token, id) => {
		const selectedGroupToken = token.options.groupId && $(`.tokenselected[data-group-id="${token.options.groupId}"]:not(.ui-draggable-disabled)`).length > 0
		if ((token.isPlayerLocked() || token.isDMLocked()) && !selectedGroupToken) return;

		$(`#scene_map_container .token[data-id='${id}'], [data-darkness='darkness_${id.replaceAll("/", "")}']`).remove();
		let sceneToken = $(`div.token[data-id='${id}']`)


		let tokenImageClientPosition = $(`div.token[data-id='${id}']>.token-image`)[0].getBoundingClientRect();
		let tokenImagePosition = $(`div.token[data-id='${id}']>.token-image`).position();
		let tokenImageWidth = (tokenImageClientPosition.width) / (window.ZOOM);
		let tokenImageHeight = (tokenImageClientPosition.height) / (window.ZOOM);
		let tokenTop = (sceneToken.position().top + tokenImagePosition.top) / (window.ZOOM);
		let tokenBottom = tokenTop + tokenImageHeight;
		let tokenLeft = (sceneToken.position().left  + tokenImagePosition.left) / (window.ZOOM);
		let tokenRight = tokenLeft + tokenImageWidth;
		
		furthest_coord.top  = (furthest_coord.top  == undefined) ? tokenTop : Math.min(furthest_coord.top, tokenTop)
		furthest_coord.left  = (furthest_coord.left  == undefined) ? tokenLeft : Math.min(furthest_coord.left, tokenLeft)

		furthest_coord.right  = (furthest_coord.right  == undefined) ? tokenRight : Math.max(furthest_coord.right, tokenRight)
		furthest_coord.bottom  = (furthest_coord.bottom  == undefined) ? tokenBottom : Math.max(furthest_coord.bottom , tokenBottom)
	});

	let centerPointRotateOrigin;
	if(window.CURRENTLY_SELECTED_TOKENS.length == 1 && window.TOKEN_OBJECTS[window.CURRENTLY_SELECTED_TOKENS[0]].isAoe()){
		let id = window.CURRENTLY_SELECTED_TOKENS[0];
		let rayAngle = 90;
		let ray = new Ray({x: (furthest_coord.left + furthest_coord.right)/2, y: (furthest_coord.top + furthest_coord.bottom)/2}, degreeToRadian(parseFloat($(`div.token[data-id='${id}']`).css('--token-rotation')) % 360 - rayAngle));	
		let dir = ray.dir;
		let tokenWidth = window.TOKEN_OBJECTS[id].sizeWidth();
		let tokenHeight = window.TOKEN_OBJECTS[id].sizeHeight();
		let widthAdded = tokenHeight;
		
		centerPointRotateOrigin = { x: (furthest_coord.left + furthest_coord.right)/2 + (widthAdded*dir.x/2),
					    y: (furthest_coord.top + furthest_coord.bottom)/2 + (widthAdded*dir.y/2) };


	} else {
		centerPointRotateOrigin = { x: (furthest_coord.left + furthest_coord.right)/2,
					    y: (furthest_coord.top + furthest_coord.bottom)/2 };
	}
	$('.grouprotate').css('transform-origin', `${centerPointRotateOrigin.x}px ${centerPointRotateOrigin.y}px` )
	return centerPointRotateOrigin;
}
function grouprotate_rotate(angle) {
	$(`.grouprotate`).css({
		'rotate': `${angle}deg`		
	});
}
function grouprotate_commit(angle) {
	forSelTokens((token, id) => {
		const selectedGroupToken = token.options.groupId && $(`.tokenselected[data-group-id="${token.options.groupId}"]:not(.ui-draggable-disabled)`).length > 0
		if ((token.isPlayerLocked() || token.isDMLocked()) && !selectedGroupToken) return;
		let sceneToken = $(`#tokens .token[data-id='${id}']`)

		token.options.rotation = angle + parseFloat(sceneToken.css('--token-rotation'))
		if (window.CURRENTLY_SELECTED_TOKENS.length > 1 || !token.isAoe()){
			sceneToken.css('rotate', `-${angle%360}deg`);
			currentplace = sceneToken.offset();
		} else {	
			sceneToken.css('rotate',`-${(angle+parseFloat(sceneToken.css('--token-rotation')))%360}deg`);
			currentplace = sceneToken.find('.token-image').offset();
		}
		newCoords = convert_point_from_view_to_map(currentplace.left, currentplace.top, true)
		token.options.left = `${newCoords.x}px`;
		token.options.top = `${newCoords.y}px`;
	});
	$(`.grouprotate`).remove();
	//not sure why it re-sets selected to true here (should already be true?)
	forSelTokens((token) => ((token.selected = true) && token.place_sync_persist(0)));
	setTimeout(function(){
		delete window.key_rotation_pause;
	},200)	
}


/// draws a rectangle around every selected token, and adds a rotation grabber
async function do_draw_selected_token_bounding_box() {
	const isDrawingPolygon = window.DRAWSHAPE === 'polygon' && (window.BEGIN_MOUSEX?.length > 0 || window.drawTokenWallPolygon);
	if (!isDrawingPolygon)
		clear_temp_canvas(); //todo: should be unnecessary now (for new selectbox)
	remove_selected_token_bounding_box()
	// hold a separate list of selected ids so we don't have to iterate all tokens during bulk token operations like rotation
	window.CURRENTLY_SELECTED_TOKENS = [];
	let promises = [];
	let groupIDs = [];
	forTokens((token, id) => {
		if(!token.selected) return;
		const selector = "div[data-id='" + id + "']";
		promises.push(new Promise((resolve) => {
			toggle_player_selectable(token, $("#tokens").find(selector)); 
			resolve();
		}));	
		window.CURRENTLY_SELECTED_TOKENS.push(id);	
		$("#tokens").find(selector).toggleClass('tokenselected', true);	
		$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${id}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');
		if(token.options.groupId && !groupIDs.includes(token.options.groupId)){
			groupIDs.push(token.options.groupId)
		}
									
	})

	for(let index=0; index<groupIDs.length; index++){
		let tokens = $(`.token[data-group-id='${groupIDs[index]}']`)
		tokens.each(function(){
			if(window.CURRENTLY_SELECTED_TOKENS.includes($(this).attr('data-id')))
				return;
			$(this).toggleClass('tokenselected', true);	
			$(`:is(#combat_area, #combat_area_carousel) tr[data-target='${$(this).attr('data-id')}']`).toggleClass('selected-token', getCombatTrackerSettings().ct_selected_token == '1');		
			const tokenObject = window.TOKEN_OBJECTS[$(this).attr('data-id')];
			if (tokenObject){
				tokenObject.selected = true;
				window.CURRENTLY_SELECTED_TOKENS.push($(this).attr('data-id'));
			}
		})
	}

	Promise.allSettled(promises)
		.then(() => {
			if (window.CURRENTLY_SELECTED_TOKENS == undefined || window.CURRENTLY_SELECTED_TOKENS.length == 0) {
				return;
			}
			// find the farthest edges of our tokens
			let top = undefined;
			let bottom = undefined;
			let right = undefined;
			let left = undefined;

			forSelTokens((token, id) => {
				const sceneToken = $(`div.token[data-id='${id}']`);
				if ((!window.DM || token.options.lockRestrictDrop == "declutter") && sceneToken.css('display') == 'none') return;

			
				sceneToken.toggleClass('token-small-drag-target', token.options.size * window.ZOOM < 6);
				

				const tokenPosition = sceneToken.position();
				const tokenImage = $(`div.token[data-id='${id}']>.token-image`);
				let tokenImageClientPosition = tokenImage[0].getBoundingClientRect();
				let tokenImagePosition = tokenImage.position();
				let tokenImageWidth = (tokenImageClientPosition.width) / (window.ZOOM);
				let tokenImageHeight = (tokenImageClientPosition.height) / (window.ZOOM);
				let tokenTop = (tokenPosition.top + tokenImagePosition.top) / (window.ZOOM);
				let tokenBottom = tokenTop + tokenImageHeight;
				let tokenLeft = (tokenPosition.left  + tokenImagePosition.left) / (window.ZOOM);
				let tokenRight = tokenLeft + tokenImageWidth;
				if (top == undefined) {
					top = tokenTop;
				} else {
					top = Math.min(top, tokenTop);
				}
				if (bottom == undefined) {
					bottom = tokenBottom;
				} else {
					bottom = Math.max(bottom, tokenBottom);
				}
				if (left == undefined) {
					left = tokenLeft;
				} else {
					left = Math.min(left, tokenLeft);
				}
				if (right == undefined) {
					right = tokenRight;
				} else {
					right = Math.max(right, tokenRight);
				}
				if(token.options.audioChannel?.audioArea != undefined){
					drawPolygon(temp_context, token.options.audioChannel.audioArea, 'rgba(255, 0, 0, 0.3)', true, undefined, undefined, undefined, token.options.audioChannel.audioAreaOrigScale);
				}
			});
			
			// add 10px to each side of out bounding box to give the tokens a little space
			let borderOffset = 10;
			top = (top - borderOffset);
			left = (left - borderOffset);
			right = right + borderOffset;
			bottom = bottom + borderOffset;
			let width = right - left;
			let height = bottom - top;
			const singleAoe = window.CURRENTLY_SELECTED_TOKENS.length == 1 && window.TOKEN_OBJECTS[window.CURRENTLY_SELECTED_TOKENS[0]].isAoe();
			const isGroupSelect = window.CURRENTLY_SELECTED_TOKENS.length > 1;
			
			// draw the bounding box
			draw_select_box(left, top, width, height, false, true, isGroupSelect, singleAoe);
		})	
		
	throttleLight();
}


// a map aware dragger that we control (should be robust to panning and zoom)
// provide up/down/move callbacks that receive the dragger object
// todo: test with mouse zoom wheel
function install_map_dragger(element, callbacks) {
	const dragger = {
		isDragging: false,
		x: 0, y: 0,   //current pos
		dx: 0, dy: 0, //each move
		startX: 0, startY: 0, //drag start
		element: element,
		button: callbacks.button || 0, //which button
		remove: function() {
			element.removeEventListener('pointerdown',down);
			element.removeEventListener('pointerup',up);
			element.removeEventListener('pointermove',move);
		}
	};
	function toMap(e) {
		const mapRect = document.getElementById('VTT').getBoundingClientRect();
		const x = (e.clientX - mapRect.left) / window.ZOOM;
		const y = (e.clientY - mapRect.top) / window.ZOOM;
		return [x, y];
	}
	function down(e) {
		if (e.button !== dragger.button) return;
		dragger.isDragging = true;
		element.setPointerCapture(e.pointerId);
		e.preventDefault();		
		const [x, y] = toMap(e)
		dragger.x = dragger.startX = x;
		dragger.y = dragger.startY = y;
		callbacks?.start(dragger, e);
	}
	function move(e) {
		if (!dragger.isDragging) return;
		const threshold = 50; // pixels from edge
		const speed = 10;
		if (e.clientX > window.innerWidth - threshold) {
			window.scrollBy(speed, 0);
		} else if (e.clientX < threshold) {
			window.scrollBy(-speed, 0);
		}
		if (e.clientY > window.innerHeight - threshold) {
			window.scrollBy(0, speed);
		} else if (e.clientY < threshold) {
			window.scrollBy(0, -speed);
		}
		const [x, y] = toMap(e)		
		dragger.dx = x - dragger.x;
		dragger.dy = y - dragger.y;
		dragger.x = x;
		dragger.y = y;		
		callbacks?.drag(dragger, e);				
	}
	function up(e) {
		dragger.isDragging = false;		
		element.releasePointerCapture(e.pointerId);
		callbacks?.stop(dragger, e);		
	}
	element.addEventListener('pointerdown', down);
	element.addEventListener('pointermove', move);
	element.addEventListener('pointerup', up);
	return dragger;
}

function install_grabbers() {
	install_map_dragger(document.getElementById('rot-grab'), {
		start: function(d,e) {
			remove_selected_token_bounding_box(true, false);			
		},
		drag: function(d,e) {
			// rotate all selected tokens to face the grabber, but only for this user while dragging
			forSelTokens((token) => {
				token.rotate(rotation_towards_cursor(token, d.x, d.y, e.shiftKey));
			});
		},
		stop: function(d,e) {
			forSelTokens((token) => token.place_sync_persist());
			draw_selected_token_bounding_box();	
		}
	});
	install_map_dragger(document.getElementById('group-rot-grab'), {
		start: function(d,e) {
			d.centerPointRotateOrigin = grouprotate_create();
			//angle of grabber from center
			d.startAngle = Math.atan2(d.y - d.centerPointRotateOrigin.y, d.x - d.centerPointRotateOrigin.x) * (180 / Math.PI);
			remove_selected_token_bounding_box(false, true);
		},
		drag: function(d,e) {
			let mouseAngle = Math.atan2(d.y - d.centerPointRotateOrigin.y, d.x - d.centerPointRotateOrigin.x) * (180 / Math.PI);
			const snap = (shiftHeld == true) ? 
				['3', '2'].includes(window.CURRENT_SCENE_DATA.gridType) ? 
					30 : 
					45 : 
				1;
		
			d.angle = (360 + mouseAngle - d.startAngle) % 360;
			d.angle = (Math.round(d.angle / snap) * snap + 360.0) % 360.0;
			if(window.CURRENTLY_SELECTED_TOKENS.length == 1 &&
			   window.TOKEN_OBJECTS[window.CURRENTLY_SELECTED_TOKENS[0]].isAoe()){
				d.angle = rotation_towards_cursor_from_point(d.centerPointRotateOrigin.x, d.centerPointRotateOrigin.y,
									     d.x, d.y, e.shiftKey);
				// account for group rotation grabber being at corner
				d.angle -= parseFloat($(`.token[data-id='${window.CURRENTLY_SELECTED_TOKENS[0]}']`).css('--token-rotation')); 
			}
			grouprotate_rotate(d.angle);
		},
		stop: function(d,e) {
			grouprotate_commit(d.angle);
			draw_selected_token_bounding_box();	
		}
	});
}

function remove_selected_token_bounding_box(keep_grabber=false, keep_group_grabber=false) {
	hide_select_box();
}

function copy_selected_walls(teleporterTokenId=undefined) {
	
	if (!window.DM) return;
	window.TOKEN_PASTE_BUFFER = [];
	let bounds = {
		top: Infinity,
		left: Infinity,
		bottom: -Infinity,
		right: -Infinity,
		hpps: window.CURRENT_SCENE_DATA.hpps,
		vpps: window.CURRENT_SCENE_DATA.vpps
	};
	for (let i=0; i<window.selectedWalls.length; i++) {
		let wall = window.selectedWalls[i].wall;
		const pt1 ={ 
			x: wall[3],
			y:wall[4],
		}
		const pt2 ={ 
			x: wall[5],
			y:wall[6],
		}
		
		bounds = {
			...bounds,
			top: pt1.y < bounds.top ? pt1.y : bounds.top,
			left: pt1.x < bounds.left ? pt1.x : bounds.left,
			bottom: pt1.y  > bounds.bottom ? pt1.y : bounds.bottom,
			right: pt1.x > bounds.right ? pt1.x : bounds.right
		}
		bounds = {
			...bounds,
			top: pt2.y < bounds.top ? pt2.y : bounds.top,
			left: pt2.x < bounds.left ? pt2.x : bounds.left,
			bottom: pt2.y  > bounds.bottom ? pt2.y : bounds.bottom,
			right: pt2.x > bounds.right ? pt2.x : bounds.right
		}

		const tokenId = window.selectedWalls[i].tokenId;
		let token;
		if(window.TOKEN_OBJECTS[tokenId] != undefined){
			token = $.extend(true, {}, window.TOKEN_OBJECTS[tokenId]);
		}
		window.TOKEN_PASTE_BUFFER.push({wall:wall, token:token});
		
	}
	window.TOKEN_PASTE_BOUNDS = bounds;
	
	
}
function paste_selected_walls(x, y) {
	if (!window.DM) return;
	if (window.TOKEN_PASTE_BUFFER == undefined) {
		window.TOKEN_PASTE_BUFFER = [];
	}
	deselect_all_tokens();
	const originalSelected = JSON.parse(JSON.stringify(window.selectedWalls));
	window.selectedWalls = [];
	const undoArray =[];
	for (let i = 0; i < window.TOKEN_PASTE_BUFFER.length; i++) {
		const wall = [...window.TOKEN_PASTE_BUFFER[i].wall]
		
		const pt1 ={
			x: wall[3],
			y: wall[4]

		};
		const pt2 = {
			x: wall[5],
			y: wall[6]
		}


		
		let mapView = convert_point_from_view_to_map(x, y, true);

		let bounds = window.TOKEN_PASTE_BOUNDS;
		let newX1 = (pt1.x - (bounds.right + bounds.left)/2)/bounds.hpps;
		let newY1 = (pt1.y - (bounds.bottom + bounds.top)/2)/bounds.vpps;

		let newX2 = (pt2.x - (bounds.right + bounds.left)/2)/bounds.hpps;
		let newY2 = (pt2.y - (bounds.bottom + bounds.top)/2)/bounds.vpps;

		const scale = wall[8];
		const adjustedScale = wall[8]/window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion;					
				
		

		wall[3] = Math.round(mapView.x*adjustedScale + newX1*window.CURRENT_SCENE_DATA.hpps)
		wall[4] = Math.round(mapView.y*adjustedScale + newY1*window.CURRENT_SCENE_DATA.vpps)
		wall[5] = Math.round(mapView.x*adjustedScale + newX2*window.CURRENT_SCENE_DATA.hpps)
		wall[6] = Math.round(mapView.y*adjustedScale + newY2*window.CURRENT_SCENE_DATA.vpps)

		window.DRAWINGS.push([...wall]);
		undoArray.push([...wall]);


		pt1.x = wall[3]/scale*window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion;
		pt1.y = wall[4]/scale*window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion;
		pt2.x = wall[5]/scale*window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion;
		pt2.y = wall[6]/scale*window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion;
		const [x1,y1,x2,y2] = [wall[3]/scale, wall[4]/scale, wall[5]/scale, wall[6]/scale];
		const doorTokenId = `${x1}${y1}${x2}${y2}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','');
		const drawIndex = window.DRAWINGS.findIndex(d => JSON.stringify(d)==JSON.stringify(wall));
		const token = window.TOKEN_PASTE_BUFFER[i].token;

		if(token != undefined){
			const newOptions = $.extend(true, [], token.options);
			const midX = Math.floor((x1+x2)*adjustedScale/2);
			const midY = Math.floor((y1+y2)*adjustedScale/2);
			let options = {
				...newOptions,
				left: `${parseFloat(midX) - 25}px`,
				top: `${parseFloat(midY) - 25}px`,
				id: doorTokenId
			};
			create_update_token(options, noScale=true)
		}
		window.selectedWalls.push({pt1: pt1, pt2: pt2, wall: wall, tokenId: doorTokenId, drawIndex: drawIndex})
	}

	pushWallUndo({undo: [...undoArray], selectedWalls: originalSelected});
	
	redraw_light_walls({wallsChanged: true});
	redraw_drawn_light(); // could limit this to point line of sight tool drawings
	redraw_drawings(); // could limit this to point line of sight tool drawings
	redraw_fog(); // could limit this to point line of sight tool drawings
	redraw_elev(); // could limit this to point line of sight tool drawings
	redraw_light();
	sync_drawings({wallsChanged: true});

}
function copy_selected_tokens(teleporterTokenId=undefined) {
	if(teleporterTokenId){
		const selectedTokens = window.CURRENTLY_SELECTED_TOKENS.slice(0);
		const tokens = {};
		forSelTokens((token,id) => (tokens[id] = $.extend(true, {}, token)));
		window.TELEPORTER_PASTE_BUFFER = {
			'targetToken': teleporterTokenId,
			'tokens': tokens
		}
	}
	else{
		if (!window.DM) return;
		window.TOKEN_PASTE_BUFFER = [];
		let bounds = {
			top: Infinity,
			left: Infinity,
			bottom: -Infinity,
			right: -Infinity,
			hpps: window.CURRENT_SCENE_DATA.hpps,
			vpps: window.CURRENT_SCENE_DATA.vpps
		};
		forTokens((token, id) => {
			if (token.selected) { 
				bounds = {
					...bounds,
					top: parseInt(token.options.top) < bounds.top ? parseInt(token.options.top) : bounds.top,
					left: parseInt(token.options.left) < bounds.left ? parseInt(token.options.left) : bounds.left,
					bottom: parseInt(token.options.top)+parseInt(token.options.size) > bounds.bottom ? parseInt(token.options.top)+parseInt(token.options.size) : bounds.bottom,
					right: parseInt(token.options.left)+parseInt(token.options.size) > bounds.right ? parseInt(token.options.left)+parseInt(token.options.size) : bounds.right
				}
				window.TOKEN_PASTE_BUFFER.push({id: id, left: token.options.left, top: token.options.top});
			}
		})
		window.TOKEN_PASTE_BOUNDS = bounds;
	}
	
}

function paste_selected_tokens(x, y, teleporter = undefined) {
	if (!teleporter && !window.DM) return;
	if (window.TOKEN_PASTE_BUFFER == undefined) {
		window.TOKEN_PASTE_BUFFER = [];
	}
	deselect_all_tokens();
	if(teleporter){
		for (let i in window.TELEPORTER_PASTE_BUFFER.tokens) {	
			let options = $.extend(true, {}, window.TELEPORTER_PASTE_BUFFER.tokens[i].options);
			window.all_token_objects[i] = new Token(options);
            const forceSize = true;
			const animationDuration = 0;
			place_token_at_map_point(options, x, y, forceSize, animationDuration);	
			window.TOKEN_OBJECTS[i].selected = true;			
		}
		window.TELEPORTER_PASTE_BUFFER = undefined;
	}
	else{
		for (let i = 0; i < window.TOKEN_PASTE_BUFFER.length; i++) {
			let id = window.TOKEN_PASTE_BUFFER[i]?.id;
			let token = window.all_token_objects[id];
			if(token == undefined || (token.isPlayer() && window.TOKEN_OBJECTS[id])) continue;
			let options = $.extend(true, {}, token.options);
			let newId = token.isPlayer() ? id : uuid();
			options.id = newId;
			if(options.audioChannel != undefined){
				options.audioChannel.token = newId;
				options.audioChannel.audioId = uuid();
			}
			// TODO: figure out the location under the cursor and paste there instead of doing center of view
			options.init = token.isPlayer() ? options.init : undefined;
			options.ct_show = token.isPlayer() ? options.ct_show : undefined;
			options.combatGroup = token.isPlayer() ? options.combatGroup : undefined;
			options.selected = true;
			
			let mapView = convert_point_from_view_to_map(x, y, true);

			let bounds = window.TOKEN_PASTE_BOUNDS;
			let left = (parseFloat(window.TOKEN_PASTE_BUFFER[i]?.left) - (bounds.right+bounds.left)/2)/bounds.hpps;
			let top = (parseFloat(window.TOKEN_PASTE_BUFFER[i]?.top) - (bounds.bottom+bounds.top)/2)/bounds.vpps;


			options.top = `${mapView.y + top*window.CURRENT_SCENE_DATA.vpps}px`;
			options.left = `${mapView.x + left*window.CURRENT_SCENE_DATA.hpps}px`;
			create_update_token(options);
			// deselect the old and select the new so the user can easily move the new tokens around after pasting them
			if(typeof window.TOKEN_OBJECTS[id] !== "undefined"){
				window.TOKEN_OBJECTS[id].selected = false;
				window.TOKEN_OBJECTS[id].place_sync_persist();
			}

			if (id in window.JOURNAL.notes) {
				window.JOURNAL.notes[newId] = structuredClone(window.JOURNAL.notes[id]);
				let copiedNote = window.JOURNAL.notes[newId];
				copiedNote.title = window.all_token_objects[id].options.name;
				window.JOURNAL.persist();
				window.MB.sendMessage('custom/myVTT/note',{
					id: newId,
					note:copiedNote
				});
			}

			window.TOKEN_OBJECTS[newId].selected = true;
			window.TOKEN_OBJECTS[newId].place_sync_persist();
			if(token.isPlayer() && options.ct_show != undefined){
				let findSVG = $('<svg class="findSVG" xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 0 24 24" width="24px" fill="#000000"><path d="M0 0h24v24H0z" fill="none"/><path d="M12 11c1.33 0 4 .67 4 2v.16c-.97 1.12-2.4 1.84-4 1.84s-3.03-.72-4-1.84V13c0-1.33 2.67-2 4-2zm0-1c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm6 .2C18 6.57 15.35 4 12 4s-6 2.57-6 6.2c0 2.34 1.95 5.44 6 9.14 4.05-3.7 6-6.8 6-9.14zM12 2c4.2 0 8 3.22 8 8.2 0 3.32-2.67 7.25-8 11.8-5.33-4.55-8-8.48-8-11.8C4 5.22 7.8 2 12 2z"/></svg>')
				let playerCTRow = $(`#combat_area tr[data-target='${token.options.id}']`);
				let findButton = playerCTRow.find('.findTokenCombatButton')
				findButton.empty().append(findSVG);
			}
		}
	}

	
    
	draw_selected_token_bounding_box();
}
function delete_selected_walls() {
	if(window.DM && window.selectedWalls?.length>0){
		const originalSelected = JSON.parse(JSON.stringify(window.selectedWalls));
		const redoArray = [];
		for(let i=0; i<window.selectedWalls.length; i++){
			const wall = window.selectedWalls[i].wall;
			redoArray.push([...wall]);
			const drawIndex = window.DRAWINGS.findIndex(d => JSON.stringify(d)==JSON.stringify(wall));
			if (drawIndex > -1) { 
			  window.DRAWINGS.splice(drawIndex, 1); 
			}
			const tokenId = window.selectedWalls.tokenId;
			if(window.TOKEN_OBJECTS[tokenId] != undefined){
				window.TOKEN_OBJECTS[tokenId].delete();
			}
		}
		pushWallUndo({redo: [...redoArray], selectedWalls: originalSelected});
		window.selectedWalls =[];
		redraw_light_walls({wallsChanged: true});
		redraw_drawn_light(); // could limit this to point line of sight tool drawings
		redraw_drawings(); // could limit this to point line of sight tool drawings
		redraw_fog(); // could limit this to point line of sight tool drawings
		redraw_elev(); // could limit this to point line of sight tool drawings
		redraw_light();
		sync_drawings({wallsChanged: true});
	}
}
function delete_selected_tokens(removeFromCombatTracker = true) {
	// move all the tokens into a separate list so the DM can "undo" the deletion
	let tokensToDelete = [];
	forTokens((token) => {
		if (token.selected) {
			if (window.DM || token.options.deleteableByPlayers == true) {				
				tokensToDelete.push(token);
			}
		}
	})

	if (tokensToDelete.length == 0) return;
	window.TOKEN_OBJECTS_RECENTLY_DELETED = {};
	tokensToDelete.forEach(t => window.TOKEN_OBJECTS_RECENTLY_DELETED[t.options.id] = Object.assign({}, t.options));
	for (let i = 0; i < tokensToDelete.length; i++) {
		tokensToDelete[i].delete(true, removeFromCombatTracker);
	}
	draw_selected_token_bounding_box(); // redraw the selection box
}

function undo_delete_tokens() {
	if (!window.DM) return;
	for (let id in window.TOKEN_OBJECTS_RECENTLY_DELETED) {
		let options = window.TOKEN_OBJECTS_RECENTLY_DELETED[id];
		create_update_token(options);
	}
	window.TOKEN_OBJECTS_RECENTLY_DELETED = {};
}

