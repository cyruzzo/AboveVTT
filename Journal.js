/**
 * JournalManager (WIP)
 * Is the tab on the sidebar that allows you to write notes
 		* Requires journalPanel = new Sidebar();
		* All of its DOM elements attach to journalPanel tree 
 * Also holds notes attached to tokens
 * 
 */
cached_journal_items = {};

const AVTT_JOURNAL_CHUNK_SIZE = 100000;
const AVTT_JOURNAL_CHUNK_STRATEGY = "chunked-json";
function avttPromisifyIdbRequest(request) {
	if (!request) {
		return Promise.reject(new Error("Missing IDB request"));
	}
	return new Promise((resolve, reject) => {
		request.onsuccess = (event) => resolve(event?.target?.result);
		request.onerror = (event) => reject(event?.target?.error || event);
	});
}

function avttResolveDefaultValue(dataType) {
	return dataType === "array" ? [] : {};
}

async function avttSaveChunkedJson(objectStore, baseKey, data, options = {}) {
	if (!objectStore || !baseKey) {
		return;
	}
	const chunkSize = Number.isFinite(options?.chunkSize)
		? Math.max(1, options.chunkSize)
		: AVTT_JOURNAL_CHUNK_SIZE;
	const dataType = options?.dataType === "array" ? "array" : "object";
	const normalizedData =
		data !== undefined && data !== null ? data : avttResolveDefaultValue(dataType);

	let serialized;
	try {
		serialized = JSON.stringify(normalizedData);
	} catch (error) {
		console.warn("Failed to serialize journal payload for", baseKey, error);
		return;
	}

	let existingManifest = null;
	try {
		existingManifest = await avttPromisifyIdbRequest(objectStore.get(baseKey));
	} catch (error) {
		console.warn("Failed to read existing manifest for", baseKey, error);
	}
	const previousChunkKeys = Array.isArray(existingManifest?.journalData?.chunkKeys)
		? existingManifest.journalData.chunkKeys
		: [];
	for (const previousKey of previousChunkKeys) {
		try {
			await avttPromisifyIdbRequest(objectStore.delete(previousKey));
		} catch (error) {
			console.warn("Failed to delete stale journal chunk", previousKey, error);
		}
	}
	const newChunkKeys = [];
	for (let offset = 0, index = 0; offset < serialized.length; offset += chunkSize, index += 1) {
		const chunkValue = serialized.slice(offset, offset + chunkSize);
		const chunkKey = `${baseKey}::chunk::${index}`;
		newChunkKeys.push(chunkKey);
		try {
			await avttPromisifyIdbRequest(
				objectStore.put({ journalId: chunkKey, journalData: chunkValue }),
			);
		} catch (error) {
			console.error("Failed to store journal chunk", chunkKey, error);
			return;
		}
	}

	const manifestPayload = {
		version: 2,
		strategy: AVTT_JOURNAL_CHUNK_STRATEGY,
		chunkSize,
		chunkCount: newChunkKeys.length,
		chunkKeys: newChunkKeys,
		dataType,
		totalLength: serialized.length,
		updatedAt: Date.now(),
	};
	try {
		await avttPromisifyIdbRequest(
			objectStore.put({ journalId: baseKey, journalData: manifestPayload }),
		);
	} catch (error) {
		console.error("Failed to store journal manifest for", baseKey, error);
	}
}

async function avttLoadChunkedJson(objectStore, baseKey, options = {}) {
	if (!objectStore || !baseKey) {
		return options?.defaultValue !== undefined
			? options.defaultValue
			: avttResolveDefaultValue(options?.dataType === "array" ? "array" : "object");
	}
	let record;
	try {
		record = await avttPromisifyIdbRequest(objectStore.get(baseKey));
	} catch (error) {
		console.warn("Failed to read journal record for", baseKey, error);
		return options?.defaultValue !== undefined
			? options.defaultValue
			: avttResolveDefaultValue(options?.dataType === "array" ? "array" : "object");
	}

	const payload = record?.journalData;
	if (
		payload &&
		payload.strategy === AVTT_JOURNAL_CHUNK_STRATEGY &&
		Array.isArray(payload.chunkKeys)
	) {
		const chunks = [];
		for (const chunkKey of payload.chunkKeys) {
			try {
				const chunkRecord = await avttPromisifyIdbRequest(objectStore.get(chunkKey));
				if (typeof chunkRecord?.journalData === "string") {
					chunks.push(chunkRecord.journalData);
				}
			} catch (error) {
				console.warn("Failed to load journal chunk", chunkKey, error);
			}
		}
		const combined = chunks.join("");
		if (!combined) {
			return options?.defaultValue !== undefined
				? options.defaultValue
				: avttResolveDefaultValue(payload.dataType === "array" ? "array" : "object");
		}
		try {
			return JSON.parse(combined);
		} catch (error) {
			console.warn("Failed to parse chunked journal payload for", baseKey, error);
			return options?.defaultValue !== undefined
				? options.defaultValue
				: avttResolveDefaultValue(payload.dataType === "array" ? "array" : "object");
		}
	}

	if (payload !== undefined) {
		return payload;
	}
	if (options?.defaultValue !== undefined) {
		return options.defaultValue;
	}
	return undefined;
}

class JournalManager{
	
	
	constructor(gameid){
		this.gameid=gameid;
		this.notes = {};
		this.chapters = [];
		this.persistTimeout;

		const loadJournalPromise = (async () => {
			let journalData;
			try {
				const objectStore = gameIndexedDb.transaction(["journalData"]).objectStore(`journalData`);
				if(window.DM){
					journalData = {
						...await avttLoadChunkedJson(objectStore, `Journal`, { dataType: "object" }),
						...await avttLoadChunkedJson(objectStore, `PlayerJournal`, { dataType: "object" })
					};
				}
				else{
					journalData = await avttLoadChunkedJson(objectStore, `PlayerJournal`, { dataType: "object" })
				}
				
			} catch (error) {
				console.warn("Failed to load journal entries", error);
			}

			if (journalData === undefined) {
				if (window.DM && localStorage.getItem(`Journal${gameid}`) != null) {
					try {
						journalData = $.parseJSON(localStorage.getItem(`Journal${gameid}`));
					} catch (error) {
						console.warn("Failed to parse legacy local journal storage", error);
						journalData = {};
					}
				} else {
					journalData = {};
				}
			}
			if (typeof journalData !== "object" || journalData === null) {
				journalData = {};
			}
			this.notes = journalData;
		})();

		const loadChaptersPromise = (async () => {
			let chaptersData;
			try {
				const objectStore = gameIndexedDb.transaction(["journalData"]).objectStore(`journalData`);
				chaptersData = await avttLoadChunkedJson(objectStore, `JournalChapters`, {
					dataType: "array",
				});
			} catch (error) {
				console.warn("Failed to load journal chapters", error);
			}
			if (chaptersData === undefined) {
				if (window.DM && localStorage.getItem(`JournalChapters${gameid}`) != null) {
					try {
						chaptersData = $.parseJSON(localStorage.getItem(`JournalChapters${gameid}`));
					} catch (error) {
						console.warn("Failed to parse legacy journal chapters storage", error);
						chaptersData = [];
					}
				} else {
					chaptersData = [];
				}
			}
			if (!Array.isArray(chaptersData)) {
				chaptersData = [];
			}
			this.chapters = chaptersData;
		})();

		const loadStatBlocksPromise = loadJournalPromise.then(async () => {
			let statBlocksData;
			try {
				const globalObjectStore = globalIndexedDB.transaction(["journalData"]).objectStore(`journalData`);
				if (window.DM) {
					statBlocksData = await avttLoadChunkedJson(globalObjectStore, `JournalStatblocks`, {
						dataType: "object",
					});
				} else if (window?.CAMPAIGN_INFO?.dmId) {
					statBlocksData = await avttLoadChunkedJson(
						globalObjectStore,
						`JournalStatblocks_${window.CAMPAIGN_INFO.dmId}`,
						{ dataType: "object" },
					);
				}
			} catch (error) {
				console.warn("Failed to load journal stat blocks", error);
			}

			if (statBlocksData === undefined && window.DM) {
				const legacyStatBlocks = localStorage.getItem(`JournalStatblocks`);
				if (legacyStatBlocks != null && legacyStatBlocks !== "undefined") {
					try {
						statBlocksData = $.parseJSON(legacyStatBlocks);
					} catch (error) {
						console.warn("Failed to parse legacy stat blocks", error);
						statBlocksData = {};
					}
				}
			}

			if (statBlocksData && typeof statBlocksData === "object") {
				this.notes = {
					...this.notes,
					...statBlocksData,
				};
			}
		});

		Promise.all([loadJournalPromise, loadChaptersPromise, loadStatBlocksPromise]).then(() => {
			
			// The following through this.persist is to update issues between 1.60 and 1.61 where note text was causing syntax errors
			const notes = this.notes;
			for(let noteId in notes){
				const text = notes[noteId].text;
				if(!text)
					continue;
				notes[noteId].text = basic_sanitize_html(text);
			}
			this.persist();

			if(is_abovevtt_page()){
				this.build_journal();
				this.restore_popout_notes();
			}

			if(window.DM && !is_gamelog_popout() && is_abovevtt_page()){
				// also sync the journal
				this.sync();
			}
		});
	}
	
	setPersistTimeout = function(){
		clearTimeout(this.persistTimeout);
		this.persistTimeout = setTimeout(()=>{
			this.persist();
		}, 2000);
	}
	
	persist(allowPlayerPersist=false){
		if(!(window.DM || allowPlayerPersist)){
			return;
		}
		const executePersist = async () => {
			const notes = this.notes && typeof this.notes === "object" ? this.notes : {};
			const statBlocks = Object.fromEntries(
				Object.entries(notes).filter(([key]) => notes[key]?.statBlock === true)
			);
			const journal = Object.fromEntries(
				Object.entries(notes).filter(([key]) => notes[key]?.statBlock !== true && !notes[key]?.player)
			);
			const journalPlayersOnly = Object.fromEntries(
				Object.entries(notes).filter(([key]) => notes[key]?.statBlock !== true && notes[key]?.player)
			);
			
			const chapters = Array.isArray(this.chapters) ? this.chapters : [];

			
			try {
				const transaction = gameIndexedDb.transaction([`journalData`], "readwrite");
				const objectStore = transaction.objectStore(`journalData`);
				if(window.DM){
					await avttSaveChunkedJson(objectStore, `Journal`, journal, { dataType: "object" });
				}				
				await avttSaveChunkedJson(objectStore, `PlayerJournal`, journalPlayersOnly, { dataType: "object" })
				await avttSaveChunkedJson(objectStore, `JournalChapters`, chapters, {
					dataType: "array",
				});
			} catch (error) {
				console.warn("Failed to persist journal entries", error);
			}

			try {
				const globalObjectStore = globalIndexedDB
					.transaction(["journalData"], "readwrite")
					.objectStore(`journalData`);
				if (window.DM) {
					await avttSaveChunkedJson(globalObjectStore, `JournalStatblocks`, statBlocks, {
						dataType: "object",
					});
				} else if (window?.CAMPAIGN_INFO?.dmId) {
					await avttSaveChunkedJson(
						globalObjectStore,
						`JournalStatblocks_${window.CAMPAIGN_INFO.dmId}`,
						statBlocks,
						{ dataType: "object" },
					);
				}
			} catch (error) {
				console.warn("Failed to persist journal stat blocks", error);
			}

		};

		executePersist().catch((error) => {
			console.warn("Journal persist encountered an unexpected error", error);
		});
	}
	

	sync = mydebounce(() => {
		if(!window.DM)
			return;
		let self = this;
		const isAnyParentShared = function (chapter) {
			let parentShared = false;
			while (parentShared == false && chapter?.parentID != undefined) {
				const parentId = chapter.parentID;
				chapter = self.chapters.find(d => d.id == parentId);
				if (chapter?.shareWithPlayer)
					parentShared = true;
			}
			return parentShared;
		}
		
		window.MB.sendMessage('custom/myVTT/JournalChapters', {
			chapters: self.chapters,
			override: true
		});
		let sendNotes = [];


		for (let i in self.notes) {
			const parentFolder = self.chapters.find(d => d.notes.includes(i));
			if (self.notes[i].player || parentFolder?.shareWithPlayer || isAnyParentShared(parentFolder)) {
				self.notes[i].id = i;
				sendNotes.push(self.notes[i])
			}
		}

		self.sendNotes(sendNotes)

		
	}, 5000);
	
	sendNotes(sendNotes, updateDM = false){

		let self=this;
		if(sendNotes.length > 1 && JSON.stringify(sendNotes).length > 120000) {
			let sendNotes1 = sendNotes.slice(0, parseInt(sendNotes.length/2))
      		let sendNotes2 = sendNotes.slice(parseInt(sendNotes.length/2), sendNotes.length)
      		self.sendNotes(sendNotes1);
      		self.sendNotes(sendNotes2);
		}
		else{
			window.MB.sendMessage('custom/myVTT/notesSync',{
				notes: sendNotes,
				updateDM 
			});
		}


	}
	/**
	 * Sets the chapter to be shared with the set of players
	 * 
	 * @param {number} chapterIndex - Folder index to share
	 * @param {Array|Boolean} shareWithPlayer - Array of player userIds to share with, or true to share with all players
	 */
	share_chapter(chapterIndex, shareWithPlayer){
		const self = this;
		self.chapters[chapterIndex].shareWithPlayer = shareWithPlayer || false;
		self.persist();
		self.build_journal();
		window.MB.sendMessage('custom/myVTT/JournalChapters',{
			chapters: self.chapters
		});
		
		if(shareWithPlayer){
			const anyParentIsChapter = function (id, chapter) {
				
				let noteChapter = self.chapters.find(d => d.notes.includes(id));
				let anyParentIsChapter = noteChapter?.id == chapter.id;
				while (anyParentIsChapter == false && noteChapter?.parentID != undefined) {
					const parentId = noteChapter.parentID;
					noteChapter = self.chapters.find(d => d.id == parentId);
					if (noteChapter?.id == chapter?.id)
						anyParentIsChapter = true;
				}
				return anyParentIsChapter;
			}
			const chapter = self.chapters[chapterIndex]
			
			let sendNotes = [];


			for (let i in self.notes) {	
				if (anyParentIsChapter(i, chapter)) {
					self.notes[i].id = i;
					sendNotes.push(self.notes[i])
				}
			}
			self.sendNotes(sendNotes)
		}
		
		

	}
	isInvalidChapterParent(chapterId, targetId) {
		if (!chapterId || !targetId || chapterId === targetId) {
			return true;
		}

		let current = this.chapters.find(chapter => chapter.id === targetId);
		const visited = new Set();
		while (current?.parentID && !visited.has(current.id)) {
			if (current.parentID === chapterId) {
				return true;
			}
			visited.add(current.id);
			current = this.chapters.find(chapter => chapter.id === current.parentID);
		}

		return false;
	}
	show_rename_input(note_id, searchText=''){	
		const self = this;
				
		const input_note_title=$(`
			<input type='text' class='input-add-chapter' value='${self.notes[note_id].title?.replace(/'/g, '&#39;').replace(/"/g, '&quot;') || ""}'>
		`);
		const rename_btn = $(`.sidebar-list-item-row[data-id='${note_id}'] button.save-rename`);
		const edit_btn = $(`.sidebar-list-item-row[data-id='${note_id}'] button.edit-note`);
		input_note_title.keypress(function(e){
			if (e.which == 13 && input_note_title.val() !== "") {
				self.notes[note_id].title = input_note_title.val();
				self.sendNotes([self.notes[note_id]]);
				self.persist();
				self.build_journal(searchText);
			}

			// If the user presses escape, cancel the edit
			if (e.which == 27) {
				self.build_journal(searchText);
			}

		});
		input_note_title.off('click').on('click', function(e){
			e.stopPropagation();
		})
		input_note_title.blur(function(event){	
			let e = $.Event('keypress');
			e.which = 13;
			input_note_title.trigger(e);
		});
		edit_btn.css('visibility', 'hidden');
		rename_btn.show();
		const entry_title = $(`.sidebar-list-item-row[data-id='${note_id}'] .sidebar-list-item-row-details-title`);
		entry_title.replaceWith(input_note_title);
		
		input_note_title.focus();
	}
	build_journal(searchText){
		noisy_log('build_journal');
		let self=this;
		
		// Clear all elements from journal panel except the searchbar, which needs to stay in place between searches
		journalPanel.body.children().not('#journal-control-container, #journal-control-container *, #journal-included-content-box').remove();
		
		const searchInput = $(`<input name="journal-search" type="search" style="width:96%;margin:2%" placeholder="search journal">`);
		searchInput.off("input").on("input", mydebounce(() => {
			const searchElement = document.getElementsByName("journal-search")[0];
			const textValue = searchElement.value;
			this.build_journal(textValue);
		}, 500));
		searchInput.off("keyup").on('keyup', function(event) {
			if (event.key === "Escape") {
				$(event.target).blur();
			}
		});
		if(!searchText){
			const searchElement = document.getElementsByName("journal-search")[0];
			searchText = searchElement?.value || '';
		}
		const includeContent = $(`<div id="journal-included-content-box" style="display: flex; margin-left: 7px; top: -7px; position: relative;"><input id="journal-included-content" type="checkbox"></input><label for="journal-included-content" style="display: inline-block; margin: 0px 0px 0px 5px;">Include Note Content</label></journal>`);
		const journalControlContainer = $(`<div id="journal-control-container"></div>`);
		const expandAllButton = $(`<button class="expand-all-button token-row-button expand-collapse-button" title="Expand All Folders" style=""><span class="material-icons">expand</span></button>`);
		const collapseAllButton = $(`<button class="collapse-all-button token-row-button expand-collapse-button" title="Collapse All Folders" style=""><span class="material-icons">vertical_align_center</span></button>`);
		expandAllButton.on('click', function(){
			self.chapters.forEach(chapter => {
				chapter.collapsed = false;
			});
			self.build_journal(searchText);
		});
		collapseAllButton.on('click', function(){
			self.chapters.forEach(chapter => {
				chapter.collapsed = true;
			});
			self.build_journal(searchText);
		});
		
		const row_add_chapter=$("<div class='row-add-chapter'></div>");
		const input_add_chapter=$("<input type='text' placeholder='New folder name' class='input-add-chapter'>");
		
		input_add_chapter.on('keypress',function(e){
			if (e.which==13 && input_add_chapter.val() !== ""){
				self.chapters.push({
					title: input_add_chapter.val(),
					collapsed: false,
					notes: [],
				});
				self.persist();
				self.build_journal(searchText);
				window.MB.sendMessage('custom/myVTT/JournalChapters',{
					chapters: self.chapters
				});
				$(this).val('');
			}
		});

		const btn_add_chapter=$("<button id='btn_add_chapter'>Add Folder</button>");

		btn_add_chapter.click(function() {
			if (input_add_chapter.val() == "") {
				
				return;
			}

			self.chapters.push({
				title: input_add_chapter.val(),
				collapsed: false,
				notes: []
			});
			self.persist();
			self.build_journal(searchText);
			window.MB.sendMessage('custom/myVTT/JournalChapters',{
				chapters: self.chapters
			});
		});
		if (journalPanel.body.find('#journal-control-container').length === 0) {
			journalPanel.body.append(journalControlContainer, includeContent);
			journalControlContainer.append(searchInput);
			journalControlContainer.append(expandAllButton);
			journalControlContainer.append(collapseAllButton);
		}
		
		if(window.DM) {
			row_add_chapter.append(input_add_chapter);
			row_add_chapter.append(btn_add_chapter);
			journalPanel.body.append(row_add_chapter);
		}
		
		// Create a chapter list that sorts journal-chapters with drag and drop
		const chapter_list=$(`<ul class='folder-item-list'></ul>`);
		let draggedFolderId;
		let folderDropHandled = false;
		let journalTreeDropActive = false;
		let journalRebuildPending = false;
		let journalRebuildScheduled = false;

		const promoteChapterToRoot = (chapter, cursorY) => {
			if(!chapter)
				return;
			if(chapter.parentID !== undefined)
				delete chapter.parentID;
			const chapterIndex = self.chapters.indexOf(chapter);
			if(chapterIndex < 0)
				return;
			self.chapters.splice(chapterIndex, 1);
			const rootFolders = Array.from(document.querySelectorAll(
				'#journal-panel .folder-item-list > .folder'
			)).filter(folder => folder.getAttribute('data-id') !== chapter.id);
			let insertionIndex = self.chapters.length;
			for(const rootFolder of rootFolders){
				const rootChapterIndex = self.chapters.findIndex(currentChapter =>
					currentChapter.id === rootFolder.getAttribute('data-id')
				);
				if(rootChapterIndex < 0)
					continue;
				const rect = rootFolder.getBoundingClientRect();
				if(cursorY !== undefined && cursorY < rect.top + rect.height / 2){
					insertionIndex = rootChapterIndex;
					break;
				}
				insertionIndex = rootChapterIndex + 1;
			}
			self.chapters.splice(insertionIndex, 0, chapter);
		};
		const promoteDraggedFolderToRoot = (item, cursorY) => {
			if(window.avttJournalFolderDropHandled){
				folderDropHandled = true;
				window.avttJournalFolderDropHandled = false;
			}
			if(!item?.hasClass('folder') || folderDropHandled || item.attr('data-id') !== draggedFolderId)
				return false;
			const chapter = self.chapters.find(currentChapter => currentChapter.id === draggedFolderId);
			if(chapter?.parentID === undefined)
				return false;
			promoteChapterToRoot(chapter, cursorY);
			self.build_journal(searchText);
			return true;
		};
		chapter_list.sortable({
			items: '> .folder',
			refreshPositions: true,
			start: function(event, ui) {
				draggedFolderId = ui.item.hasClass('folder') ? ui.item.attr('data-id') : undefined;
				folderDropHandled = false;
				journalTreeDropActive = false;
				window.avttJournalFolderDropHandled = false;
				showJournalRootDropTarget();
			},
			update: function(event, ui) {
				

				// Find the old index of the dragged element
				const old_index = self.chapters.findIndex(function(chapter) {
					return chapter.id == ui.item.attr('data-id')
				});
				// Find the new index of the dragged element

				const new_index = (old_index != -1) ? ui.item.index() : self.chapters.length-1;
				// Move the dragged element to the new index
				self.chapters.splice(new_index, 0, self.chapters.splice(old_index, 1)[0]);
				self.persist();
				window.MB.sendMessage('custom/myVTT/JournalChapters',{
					chapters: self.chapters
				});
				self.build_journal(searchText);
			},
			beforeStop: function(event, ui) {
				if(promoteDraggedFolderToRoot(ui.item, event?.clientY))
					this._noFinalSort = true;
			},
			stop: function(event, ui) {
				promoteDraggedFolderToRoot(ui.item, event?.clientY);
				hideJournalRootDropTarget();
				self.build_journal(searchText);
			}
		});

		chapter_list.droppable({
		    accept: function(draggable) {
				return draggable.is('#journal-panel .folder>.folder');
			},
		    greedy: true,
			tolerance: 'pointer',
			over: function() {
				journalTreeDropActive = true;
			},
			out: function() {
				journalTreeDropActive = false;
			},
		    drop: function(e,ui) {
				folderDropHandled = true;
		    	let folderIndex = ui.draggable.attr('data-index');
		    	if(self.chapters[folderIndex].parentID){
		    		delete self.chapters[folderIndex].parentID;
		    	}else{			
					// Find the new index of the dragged element

					const new_index = (folderIndex != -1) ? ui.item.index() : self.chapters.length-1;
					// Move the dragged element to the new index
					self.chapters.splice(new_index, 0, self.chapters.splice(folderIndex, 1)[0]);
		    	}
				self.persist();
				window.MB.sendMessage('custom/myVTT/JournalChapters',{
					chapters: self.chapters
				});
				self.build_journal(searchText);

		    }
		});
		const journalRootDropOptions = {
			accept: '#journal-panel .folder',
			greedy: true,
			tolerance: 'pointer',
			drop: function(e, ui) {
				const draggedId = ui.draggable.attr('data-id');
				const chapter = self.chapters.find(currentChapter => currentChapter.id === draggedId);
				if(!chapter)
					return;
				folderDropHandled = true;
				promoteChapterToRoot(chapter, e?.clientY);
				self.persist();
				window.MB.sendMessage('custom/myVTT/JournalChapters', {
					chapters: self.chapters
				});
				self.build_journal(searchText);
			}
		};
		if(journalPanel.body.data('ui-droppable'))
			journalPanel.body.droppable('option', journalRootDropOptions);
		else
			journalPanel.body.droppable(journalRootDropOptions);
		let journalRootDropTarget = $('#avtt-journal-root-drop-target');
		const journalPanelElement = $('#journal-panel');
		const createJournalRootDropTarget = () => {
			if(journalRootDropTarget.length > 0)
				return journalRootDropTarget;
			journalRootDropTarget = $('<div id="avtt-journal-root-drop-target" aria-hidden="true"></div>').appendTo('body');
			journalRootDropTarget.css({
				position: 'fixed',
				top: 0,
				left: 0,
				width: '100vw',
				height: '100vh',
				display: 'block',
				'z-index': 1000000,
				'background-color': 'transparent',
				'pointer-events': 'none'
			});
			journalRootDropTarget.droppable({
				accept: '#journal-panel .folder',
				tolerance: 'pointer',
				drop: function(e, ui) {
					if(journalTreeDropActive)
						return;
					const draggedId = ui.draggable.attr('data-id');
					const chapter = self.chapters.find(currentChapter => currentChapter.id === draggedId);
					if(!chapter)
						return;
					window.avttJournalFolderDropHandled = true;
					promoteChapterToRoot(chapter, e?.clientY);
					self.persist();
					window.MB.sendMessage('custom/myVTT/JournalChapters', {
						chapters: self.chapters
					});
					self.build_journal(searchText);
				}
			});
			return journalRootDropTarget;
		};
		const showJournalRootDropTarget = () => {
			const rootDropTarget = createJournalRootDropTarget();
			rootDropTarget.show();
		};
		const hideJournalRootDropTarget = () => {
			if(journalRootDropTarget.length === 0)
				return;
			journalRootDropTarget.hide();
		};



		journalPanel.body.append(chapter_list);
		let chaptersWithLaterParents = [];

		let relevantNotes = {};
		let relevantChapters = [];

		// The idea behind what I've done below is to find all notes that contain the search text and then find 
		// all chapters that contain those notes, recursively to the root. I also find all chapters that contain
		// the search text and do the same. This builds out a list of relevant notes and chapters that I can then
		// use to determine which journal items are rendered and which aren't.

		if(searchText){
			const includeContentChecked = $('#journal-included-content:checked').length>0;
			for(const property in self.notes){
				if(!searchText || self.notes[property].title?.toLowerCase().indexOf(searchText?.toLowerCase()) > -1 || (includeContentChecked && self.notes[property].plain?.toLowerCase().indexOf(searchText?.toLowerCase()) > -1)){
					relevantNotes[property] = self.notes[property];
				}
			}
			
			let traverseChaptersUp = function(chapter){
				if(chapter.parentID){
					let parent = self.chapters.find(c => c.id == chapter.parentID);
					if(parent){
						relevantChapters.push(parent);
						traverseChaptersUp(parent);
					}
				}
			}
			
			let traverseChaptersDown = function(chapter){
				noisy_log('Traverse chapters down');
				noisy_log(chapter);
				noisy_log(self.chapters);
				if(chapter.notes){
					chapter.notes.forEach(note_id => {
						if(!relevantNotes[note_id]){
							relevantNotes[note_id] = self.notes[note_id];
						}
					});
				}
				if(chapter.id){
					let childChapters = self.chapters.filter(c => c.parentID == chapter.id)
					noisy_log(childChapters);
					if(childChapters?.length > 0){
						childChapters.forEach((chapter)=> {
							noisy_log('Chapter 2', chapter);
							relevantChapters.push(chapter);
							traverseChaptersDown(chapter);
						})
					}
				}
			}
			
	
			Object.entries(relevantNotes).map(([key, value]) => ({...value, id: key})).forEach((note) => {
				let parent = self.chapters.find(chapter => chapter.notes.includes(note.id));
				if(parent){
					relevantChapters.push(parent);
					traverseChaptersUp(parent);
				}
			});
			let filteredChapters = self.chapters.filter(chapter => chapter.title?.toLowerCase().indexOf(searchText?.toLowerCase()) > -1);
			
			filteredChapters.forEach(chapter => {
				relevantChapters.push(chapter);
				traverseChaptersUp(chapter);
				traverseChaptersDown(chapter);
			});

			
			filteredChapters.forEach(chapter => {
				chapter.notes.forEach(note_id => { 
					if(!relevantNotes[note_id]){
						relevantNotes[note_id] = self.notes[note_id];
					}
				});
			});
		} else {
			relevantNotes = self.notes;
			relevantChapters = self.chapters;
		}

		for(let i=0; i<self.chapters.length;i++){
			// Check if the chapter is in relevantChapters - if not, don't render it or any children of
			const currChapter = self.chapters[i];
			if(relevantChapters.find(d => d.id == currChapter.id)){
				if(!currChapter.id){
					currChapter.id = uuid();
				}
				// A chapter title can be clicked to expand/collapse the chapter notes
				let section_chapter=$(`
					<div data-index='${i}' data-id='${currChapter.id}' class='sidebar-list-item-row list-item-identifier folder ${currChapter?.collapsed ? 'collapsed' : ''}'></div>
				`);

				// Create a sortale list of notes
				const note_list=$("<ul class='note-list'></ul>");
				section_chapter.droppable({
					accept: function(draggable) {
						const draggedId = draggable.attr('data-id');
						const targetId = section_chapter.attr('data-id');
						return draggedId && !self.isInvalidChapterParent(draggedId, targetId);
					},
					greedy: true,
					tolerance: 'pointer',
					over: function() {
						journalTreeDropActive = true;
					},
					out: function() {
						journalTreeDropActive = false;
					},
					drop: function(e,ui) {
						folderDropHandled = true;
						const targetID = $(this).attr('data-id');
						const targetIndex = Number($(this).attr('data-index'));
						const folderIndex = Number(ui.draggable.attr('data-index'));
						const draggedChapter = self.chapters[folderIndex];
						if(!draggedChapter || self.isInvalidChapterParent(draggedChapter.id, targetID))
							return;
						draggedChapter.parentID = targetID;
						const new_index = targetIndex+1;
						// Move the dragged element to the new index
						self.chapters.splice(new_index, 0, self.chapters.splice(folderIndex, 1)[0]);
						
						self.persist();
						window.MB.sendMessage('custom/myVTT/JournalChapters',{
							chapters: self.chapters
						});
						self.build_journal(searchText);

					}
				})
				let sender;
				// Make the section_chapter sortable
				section_chapter.sortable({
					refreshPositions: true,
					connectWith: "#journal-panel .folder",
					items: '> .folder, > .note-list > .sidebar-list-item-row',
					start: function(event, ui) {
						draggedFolderId = ui.item.hasClass('folder') ? ui.item.attr('data-id') : undefined;
						folderDropHandled = false;
						journalTreeDropActive = false;
						window.avttJournalFolderDropHandled = false;
						showJournalRootDropTarget();
					},
					receive: function(event, ui) {
						// Called only in case B (with !!sender == true)
						sender = ui.sender;
						let sender_index = sender.attr('data-index');
						let new_folder_index = ui.item.parent().closest('.folder').attr('data-index');
						const old_index = self.chapters[sender_index].notes.findIndex(function(note) {
							return note == ui.item.attr('data-id');
						});
						// Find the new index of the dragged element
						const new_index = (old_index != -1) ? ui.item.index() : self.chapters.length-1;
						// Move the dragged element to the new index
						self.chapters[new_folder_index].notes.splice(new_index, 0, self.chapters[sender_index].notes.splice(old_index, 1)[0]);
						self.persist();
						window.MB.sendMessage('custom/myVTT/JournalChapters',{
							chapters: self.chapters
						});
						self.build_journal(searchText);
						event.preventDefault();
					},
					update: function(event, ui) {
						// Find the old index of the dragged element
						if(sender==undefined){
							if(ui.item.hasClass('folder')){
								
								const old_index = self.chapters.findIndex(function(chapter) {
									return chapter.id == ui.item.attr('data-id')
								});

								const new_index = ui.item.next().hasClass('folder') ? ui.item.next().attr('data-index') : ui.item.prev().attr('data-index') ;
								self.chapters.splice(new_index, 0, self.chapters.splice(old_index, 1)[0]);
							}
							else{
								const old_index = currChapter.notes.findIndex(function(note) {
									return note == ui.item.attr('data-id')
								});
								// Find the new index of the dragged element
								const new_index = ui.item.index();
								// Move the dragged element to the new index
								currChapter.notes.splice(new_index, 0, currChapter.notes.splice(old_index, 1)[0]);
							}
							self.persist();
							window.MB.sendMessage('custom/myVTT/JournalChapters',{
								chapters: self.chapters
							});
							self.build_journal(searchText);
						}

					},
						beforeStop: function(event, ui) {
							if(promoteDraggedFolderToRoot(ui.item, event?.clientY))
								this._noFinalSort = true;
						},
					stop: function(event, ui) {
						promoteDraggedFolderToRoot(ui.item, event?.clientY);
						hideJournalRootDropTarget();
						self.build_journal(searchText);
					}
				});
				let folderIcon = $(`<div class="sidebar-list-item-row-img"><svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" x="0px" y="0px" viewBox="0 0 309.267 309.267" style="enable-background:new 0 0 309.267 309.267;" src="${window.EXTENSION_PATH}assets/folder.svg" xml:space="preserve">
						<g>
						<path style="fill:#F4B459;" d="M260.944,43.491H125.64c0,0-18.324-28.994-28.994-28.994H48.323c-10.67,0-19.329,8.65-19.329,19.329   v222.286c0,10.67,8.659,19.329,19.329,19.329h212.621c10.67,0,19.329-8.659,19.329-19.329V62.82   C280.273,52.15,271.614,43.491,260.944,43.491z"/>
						<path style="fill:#E4E7E7;" d="M28.994,72.484h251.279v77.317H28.994V72.484z"/>
						<path style="fill:#F4B459;" d="M19.329,91.814h270.609c10.67,0,19.329,8.65,19.329,19.329l-19.329,164.298   c0,10.67-8.659,19.329-19.329,19.329H38.658c-10.67,0-19.329-8.659-19.329-19.329L0,111.143C0,100.463,8.659,91.814,19.329,91.814z   "/>
						</g>
					</svg></div>`)
					
				let row_chapter_title=$("<div class='row-chapter'></div>");
				
				let prependIcon = (currChapter.shareWithPlayer && window.DM) ? $(`<span class="material-symbols-outlined" style='font-size:12px; margin-right: 5px;'>share</span>`) : '';
					
				let chapter_title=$(`<div class='journal-chapter-title' title='${currChapter.title}'/>`);
				chapter_title.text(currChapter.title);

				// If the user clicks the chapter title, expand/collapse the chapter notes
				chapter_title.click(function(){
					section_chapter.toggleClass('collapsed');
					currChapter.collapsed = !currChapter.collapsed;
					self.persist();
				});
				
		

				let add_note_btn=$("<button class='token-row-button' ><span class='material-symbols-outlined'>add_notes</span></button>");

				add_note_btn.click(function(){
					let new_noteid=uuid();

					const input_add_note=$("<input type='text' class='input-add-chapter' placeholder='New note title'>");
					let note_added = false;
					input_add_note.keydown(function(e){
						if(e.keyCode == 13 && input_add_note.val() !== ""){
							note_added = true;
							let new_note_title=input_add_note.val();
							self.notes[new_noteid]={
								title: new_note_title,
								text: "",
								player: false,
								plain: ""
							};
							currChapter.notes.push(new_noteid);
							window.MB.sendMessage('custom/myVTT/JournalChapters',{
								chapters: self.chapters
							});
							self.edit_note(new_noteid);
							self.persist();
							self.build_journal(searchText);
						}
						if(e.keyCode==27){
							self.build_journal(searchText);
						}
					});

					input_add_note.blur(function(event){	
						if(!note_added)	{
							let e = $.Event('keydown');
							e.keyCode = 13;
							input_add_note.trigger(e);
						}
						
					});

					row_notes_entry.empty();

					const save_note_btn=$("<button class='btn-chapter-icon'><img src='"+window.EXTENSION_PATH+"assets/icons/save.svg'></button>");

					
					row_notes_entry.append(save_note_btn);
					row_notes_entry.append(input_add_note);

					input_add_note.focus();
				});
			

				const dropboxOptions = dropBoxOptions(function (links) {
					for (let j = 0; j < links.length; j++) {
						const link = links[j].link;
						const new_note_title = links[j].name;
						const new_noteid = uuid();
						self.notes[new_noteid] = {
							title: new_note_title,
							text: `<p><span class=\"journal-site-embed\">${link}</span><p>`,
							player: false,
							plain: `${link}`
						};
						currChapter.notes.push(new_noteid);
					}
					self.persist();
					self.build_journal(searchText);
				}, true, ['images', 'video', 'audio', 'document', 'text']);
				const dropboxButton = createCustomDropboxChooser('', dropboxOptions);
				dropboxButton.addClass('token-row-button');
				

				const avttFilePickerButton = createCustomAvttChooser('', async function (files) {
					try {
						if (!currChapter.id) {
							currChapter.id = uuid();
						}
						
						const processFilesAndFolders = async (fileList, parentChapterId) => {
							const createdNoteIds = [];
							
							for (let j = 0; j < fileList.length; j++) {
								const new_note_title = fileList[j].name;
								
								if(fileList[j].type == 'FOLDER'){
									const newFolderID = uuid();
									const newFolder = {
										title: new_note_title,
										collapsed: false,
										notes: [],
										parentID: parentChapterId,
										id: newFolderID
									};
									self.chapters.push(newFolder);

									try {
										const folderContents = await self.avttJournalCollectAssets(fileList[j].path);
										if(folderContents && folderContents.length > 0) {
											await processFilesAndFolders(folderContents, newFolderID);
										}
									} catch (error) {
										console.warn('Failed to load folder contents', fileList[j].path, error);
									}
									continue;
								}
								

								const link = fileList[j].link;
								const new_noteid = uuid();
								self.notes[new_noteid] = {
									title: new_note_title,
									text: `<p><span class=\"journal-site-embed\">${link}</span><p>`,
									player: false,
									plain: `${link}`
								};
								createdNoteIds.push(new_noteid);
							}
							
							const parentChapter = self.chapters.find(ch => ch.id === parentChapterId);
							if(parentChapter) {
								parentChapter.notes.push(...createdNoteIds);
							}
							
							return createdNoteIds;
						};
						
						await processFilesAndFolders(files, currChapter.id);
						
						self.persist();
						self.build_journal(searchText);
					} catch (error) {
						console.error("Failed to import from AVTT File Picker selection", error);
						alert(error?.message || "Failed to import selection from AVTT. See console for details.");
					} finally {
						$('body>.import-loading-indicator').remove();
					}
				});
				avttFilePickerButton.addClass('token-row-button');

				const onedriveButton = createCustomOnedriveChooser('', function (links) {
					for (let j = 0; j < links.length; j++) {
						const link = links[j].link;
						const new_note_title = links[j].name;
						const new_noteid = uuid();
						self.notes[new_noteid] = {
							title: new_note_title,
							text: `<p><span class=\"journal-site-embed\">${link}</span><p>`,
							player: false,
							plain: `${link}`
						};
						currChapter.notes.push(new_noteid);
					}
					self.persist();
					self.build_journal(searchText);
				}, 'multiple', ['files'])
				onedriveButton.addClass('token-row-button');
				
				let addJournalMenu = $(`<div class='addTokenMenu'></div>`)
				addJournalMenu.append(add_note_btn, dropboxButton, avttFilePickerButton, onedriveButton);
				
				let add_fold_btn=$("<button class='token-row-button'><span class='material-icons'>create_new_folder</span></button>");
				add_fold_btn.click(function(){

					self.chapters.push({
						title: "New Folder",
						collapsed: false,
						notes: [],
						parentID: $(this).closest('.folder[data-id]').attr('data-id')
					});
					self.persist();
					self.build_journal(searchText);
					window.MB.sendMessage('custom/myVTT/JournalChapters',{
						chapters: self.chapters
					});

				});

				
	

				
				const share_fold_btn=$("<button class='token-row-button share'><span class='material-icons'>share</span></button>");
			
				
				share_fold_btn.click(function(e){
					
			

					let toggle_container = $(`<div class='note-visibility-toggle-container'></div`)

					let visibility_toggle=$("<input type='checkbox' name='allPlayers'/>");
					let visibility_row = $(`<div class='visibility_toggle_row'><label for='allPlayers'>All Players</label></div>`)
					visibility_row.append(visibility_toggle)
					toggle_container.append(visibility_row);
					visibility_toggle.change(function(){
						
						window.JOURNAL.share_chapter(i,visibility_toggle.is(":checked"));

						toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', visibility_toggle.is(":checked"));
						toggle_container.find(`input:not([name='allPlayers'])`).prop('checked', visibility_toggle.is(":checked"));
						
					
					});


					for(let j =0; j<window.playerUsers.length; j++){
						if(toggle_container.find(`input[name='${window.playerUsers[j].userId}']`).length == 0){
							let visibility_toggle=$(`<input type='checkbox' name='${window.playerUsers[j].userId}'/>`);
							let visibility_row = $(`<div class='visibility_toggle_row'><label for='${window.playerUsers[j].userId}'>${window.playerUsers[j].userName}</label></div>`)
							
							visibility_row.append(visibility_toggle)

							visibility_toggle.prop("checked",(currChapter?.shareWithPlayer instanceof Array && currChapter?.shareWithPlayer.includes(`${window.playerUsers[j].userId}`)));
							
							visibility_toggle.change(function(){
								let sharedUsers = toggle_container.find(`input:checked:not([name='allPlayers'])`).toArray().map(d => d.name);
								if(sharedUsers.length == 0)
									sharedUsers = false;
								window.JOURNAL.share_chapter(i,sharedUsers);
							});
							
							toggle_container.append(visibility_row);
						}
					}

					visibility_toggle.prop("checked",currChapter.shareWithPlayer == true);
						
					if(visibility_toggle.is(":checked"))
						toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', true);
					else
						toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', false);
					
					$('body').append(toggle_container);
					toggle_container.css({
						'top': e.clientY + 'px',
						'left': e.clientX + 'px'
					});
					create_context_background(['.note-visibility-toggle-container']);
				})

				
				
				row_chapter_title.append(folderIcon, prependIcon, chapter_title);	
				if(window.DM) {
					row_chapter_title.append(addJournalMenu,add_fold_btn, share_fold_btn);
				}	

				let containsPlayerNotes = false;
				for(let n=0; n<currChapter.notes.length;n++){
					let note_id=currChapter.notes[n];
					if(self.notes[note_id]?.player == true || (self.notes[note_id]?.player instanceof Array && self.notes[note_id].player?.includes(`${window.myUser}`))){
						containsPlayerNotes = true;
						break;
					} 
				}
				const sharedFolder = (currChapter.shareWithPlayer == true || (currChapter.shareWithPlayer instanceof Array && currChapter.shareWithPlayer.includes(`${window.myUser}`)));
				section_chapter.toggleClass('shared-folder', sharedFolder);
				if(window.DM || containsPlayerNotes || sharedFolder) {
					section_chapter.append(row_chapter_title);
				} else {
					section_chapter.append(row_chapter_title);
					section_chapter.hide();
				}

				let sharedParentFolder = false;

				if(!currChapter.parentID){
					chapter_list.append(section_chapter);
				}
				else{		
					let parentFolder = chapter_list.find(`.folder[data-id='${currChapter.parentID}']`);
					let parentID = currChapter?.parentID
					sharedParentFolder = parentFolder.closest('.shared-folder').length>0;
					if(currChapter.id == self.chapters.filter(d => d.id == parentID)[0].parentID){
						delete currChapter.parentID
					}
					if(parentFolder.length == 0){
						self.chapters.splice(self.chapters.length-1, 0, self.chapters.splice(i, 1)[0]);
						i -= 1; 
						continue;
					}	
					let containsPlayerNotes = false;
					for(let n=0; n<currChapter.notes.length;n++){
						let note_id=currChapter.notes[n];
						if(self.notes[note_id]?.player == true || (self.notes[note_id]?.player instanceof Array && self.notes[note_id]?.player.includes(`${window.myUser}`))){
							containsPlayerNotes = true;
						} 
					}

							

					if(window.DM || containsPlayerNotes || sharedFolder || sharedParentFolder) {
						parentFolder.append(section_chapter);
						parentFolder.show();
						parentFolder.parents().show();
						section_chapter.show();
					} else {
						parentFolder.append(section_chapter);
						section_chapter.hide();
					}
				}
				
				journalPanel.body.append(chapter_list);


				for(let n=0; n<currChapter.notes.length;n++){

					let note_id=currChapter.notes[n];
					
					// Check if the note is in relevantNotes - if not, don't render it
					if(! (note_id in self.notes && note_id in relevantNotes ))
						continue;
						
					if( (! window.DM) && (!sharedParentFolder) && (self.notes[note_id]?.player == false || (self.notes[note_id]?.player instanceof Array && !self.notes[note_id]?.player.includes(`${window.myUser}`))) && !(currChapter?.shareWithPlayer == true || (currChapter?.shareWithPlayer instanceof Array && currChapter?.shareWithPlayer.includes(`${window.myUser}`))))
						continue;
					
					let prependIcon = (self.notes[note_id].player && window.DM) ? $(`<span class="material-symbols-outlined" style='font-size:12px'>share</span>`) : '';
					let entry=$(`<div class='sidebar-list-item-row-item sidebar-list-item-row' data-id='${note_id}'></div>`);
					let entry_title=$(`<div class='sidebar-list-item-row-details sidebar-list-item-row-details-title' title='${self.notes[note_id].title}'></div>`);


					entry_title.text(self.notes[note_id].title);
					if(!self.notes[note_id].ddbsource){
						entry_title.click(function(){
							self.display_note(note_id);
						});
					}
					else{
						entry_title.click(function(){
							render_source_chapter_in_iframe(self.notes[note_id].ddbsource);
						});
					}
					let rename_btn = $("<button style='display:none' class='token-row-button save-rename'><img src='"+window.EXTENSION_PATH+"assets/icons/save.svg'></button>");
					





					let edit_btn=$("<button class='token-row-button edit-note'><span class='material-symbols-outlined'>edit_note</span></button>");
					edit_btn.click(function(){
						window.JOURNAL.edit_note(note_id);	
					});
					let note_index=n;

									
					entry.append(prependIcon);
					entry.append(entry_title);

					if(window.DM){
						if(!self.notes[note_id].ddbsource){
							entry.append(edit_btn);	
						}
						entry.append(rename_btn);
						
						
						const share_note_btn=$("<button class='token-row-button share'><span class='material-icons'>share</span></button>");
					
						
						share_note_btn.click(function(e){

							let toggle_container = $(`<div class='note-visibility-toggle-container'></div`)

							let visibility_toggle=$("<input type='checkbox' name='allPlayers'/>");
							let visibility_row = $(`<div class='visibility_toggle_row'><label for='allPlayers'>All Players</label></div>`)
							visibility_row.append(visibility_toggle)
							toggle_container.append(visibility_row);
							visibility_toggle.change(function(){						
								window.JOURNAL.note_visibility(note_id,visibility_toggle.is(":checked"));
								window.JOURNAL.build_journal();
								toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', visibility_toggle.is(":checked"));
								toggle_container.find(`input:not([name='allPlayers'])`).prop('checked', visibility_toggle.is(":checked"));
							});


							for(let i =0; i<window.playerUsers.length; i++){
								if(toggle_container.find(`input[name='${window.playerUsers[i].userId}']`).length == 0){
									let visibility_toggle=$(`<input type='checkbox' name='${window.playerUsers[i].userId}'/>`);
									let visibility_row = $(`<div class='visibility_toggle_row'><label for='${window.playerUsers[i].userId}'>${window.playerUsers[i].userName}</label></div>`)
									
									visibility_row.append(visibility_toggle)

									visibility_toggle.prop("checked",(self.notes[note_id].player instanceof Array && self.notes[note_id].player.includes(`${window.playerUsers[i].userId}`)));
									
									visibility_toggle.change(function(){
										let sharedUsers = toggle_container.find(`input:checked:not([name='allPlayers'])`).toArray().map(d => d.name);
										if(sharedUsers.length == 0)
											sharedUsers = false;
										window.JOURNAL.note_visibility(note_id, sharedUsers);
										window.JOURNAL.build_journal();
									});
									
									toggle_container.append(visibility_row);
								}
							}

							visibility_toggle.prop("checked",self.notes[note_id].player == true);
								
							if(visibility_toggle.is(":checked"))
								toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', true);
							else
								toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', false);
							
							$('body').append(toggle_container);
							toggle_container.css({
								'top': e.clientY + 'px',
								'left': e.clientX + 'px'
							});
							create_context_background(['.note-visibility-toggle-container']);
						})
						entry.append(share_note_btn);
					}
					
					note_list.append(entry);
					
				}

				// Create an add note button, when clicked, insert an input field above the button.
				// When the user presses enter, create a new note and insert it into the chapter.
				// If the user presses escape, cancel the edit.
				// If the user clicks outside the input field, cancel the edit.
				const row_notes_entry = $("<div class='row-notes-entry'/>");

				

				if(window.DM){
					
					let entry=$("<div class='journal-note-entry'></div>");
					entry.append(row_notes_entry);
					note_list.append(entry);
				}
				section_chapter.append(note_list);
			}
			
		}	

		if(!window.journalsortable)
			$('#journal-panel .ui-sortable').sortable('disable'); 

		let sort_button = $(`<button class="token-row-button reorder-button" title="Reorder Journal"><span class="material-icons">reorder</span></button>`);

		sort_button.on('click', function(){
			if($('#journal-panel .ui-sortable-disabled').length > 0){
				$('#journal-panel .ui-sortable').sortable('enable'); 
				window.journalsortable = true;
			}
			else{
				$('#journal-panel .ui-sortable').sortable('disable'); 
				window.journalsortable = false;
				
			}
		});
		if(window.DM){
			let chapterImport = $(`<select id='ddb-source-journal-import'><option value=''>Select a source to import</option></select>`);
			chapterImport.append($(`<option value='/magic-items'>Magic Items</option>`));
			chapterImport.append($(`<option value='/feats'>Feats</option>`));
			chapterImport.append($(`<option value='/spells'>Spells</option>`));
			chapterImport.append($(`<option value='/search'>Search</option>`));
			const sortedSources = window.ddbConfigJson.sources.sort((a, b) => a.description.localeCompare(b.description, 'en'));
			for(let source=0; source<sortedSources.length; source++){
				const currentSource = sortedSources[source]
				if(currentSource.sourceURL == '' || currentSource.name == 'HotDQ' || currentSource.name == 'RoT')
					continue;
				const sourcetitle = currentSource.description;
				const sourceValue = currentSource.sourceURL.replaceAll(/sources\//gi, '');

				chapterImport.append($(`<option value='${sourceValue}'>${sourcetitle}</option>`));
			}
			
			
			chapterImport.on('change', function(){
				let source = this.value;
				journalPanel.display_sidebar_loading_indicator('Loading Chapters');
				try{
					if (source == '/magic-items' || source == '/feats' || source == '/spells' || source == '/search'){
						let new_noteid=uuid();
						let new_note_title = source.replaceAll(/-/g, ' ')
												.replaceAll(/\//g, '')
												.replaceAll(/\b\w/g, l => l.toUpperCase());

						self.notes[new_noteid]={
							title: new_note_title,
							text: "",
							player: false,
							plain: "",
							ddbsource: `https://www.dndbeyond.com${source}`
						};
						let chapter = self.chapters.find(x => x.title == 'Compendium')
						if(!chapter){
							self.chapters.push({
								title: 'Compendium',
								collapsed: false,
								notes: [],
							});
							chapter = self.chapters[self.chapters.length-1];
						}
						
						chapter.notes.push(new_noteid);
						self.persist();
						self.build_journal(searchText);
						journalPanel.remove_sidebar_loading_indicator();
					}
					else{
						self.chapters.push({
							title: window.ddbConfigJson.sources.find(d=> d.sourceURL.includes(source))?.description,
							collapsed: false,
							notes: [],
						});	

						window.ScenesHandler.build_adventures(function() {
							window.ScenesHandler.build_chapters(source, function(){
								for(let chapter in window.ScenesHandler.sources[source].chapters){
									let new_noteid=uuid();
									let new_note_title = window.ScenesHandler.sources[source].chapters[chapter].title;
									self.notes[new_noteid]={
										title: new_note_title,
										text: "",
										player: false,
										plain: "",
										ddbsource: window.ScenesHandler.sources[source].chapters[chapter].url
									};
									self.chapters[self.chapters.length-1].notes.push(new_noteid);
								}
								self.persist();
								self.build_journal(searchText);
								journalPanel.remove_sidebar_loading_indicator();
							});
						});
					}
				}
				catch {
					journalPanel.remove_sidebar_loading_indicator();
				}
				
			})

			$('#journal-panel .sidebar-panel-body').prepend(sort_button, chapterImport);

			$.contextMenu({
		        selector: "#journal-panel .row-chapter",
		        build: function(element, e) {

		            let menuItems = {};

					let i = self.chapters.findIndex(d=>d.id==$(element).closest('[data-id]').attr('data-id'))
					const currChapter = self.chapters[i];

		            menuItems["rename"] = {
		                name: "Rename",
		                callback: function(itemKey, opt, originalEvent) {
		                    let input_chapter_title=$(`<input type='text' class='input-add-chapter' value='${currChapter.title?.replace(/'/g, '&#39;').replace(/"/g, '&quot;') || ""}'>`);
	
							input_chapter_title.keypress(function(e){
								
								if (e.which == 13 && input_chapter_title.val() !== "") {
									currChapter.title = input_chapter_title.val();
									window.MB.sendMessage('custom/myVTT/JournalChapters',{
										chapters: self.chapters
									});
									self.persist();
									self.build_journal(searchText);
								}

								// If the user presses escape, cancel the edit
								if (e.which == 27) {
									self.build_journal(searchText);
								}
							});
							input_chapter_title.off('click.prevent').on('click.prevent', function(e){
								e.stopPropagation();
							})
							input_chapter_title.blur(function(){		
								let e = $.Event('keypress');
							    e.which = 13;
							    input_chapter_title.trigger(e);
							});
							let row_chapter_title = $(element).find('.journal-chapter-title');
							row_chapter_title.empty();
							row_chapter_title.append(input_chapter_title);
							input_chapter_title.focus();

			            }   
	            	};     
	            	menuItems['export'] = {
	                    name: "Export Folder",
	                    callback: function (itemKey, opt, e) {
	                        let folder_export = function(notes, chapters) {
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
	                            let datetime = `${currentdate.getFullYear()}-${(currentdate.getMonth()+1)}-${currentdate.getDate()}`
	                         
	                            DataFile.notes = notes;
	                            DataFile.journalchapters = chapters;
	                            download(b64EncodeUnicode(JSON.stringify(DataFile,null,"\t")),`${window.CAMPAIGN_INFO.name}-${datetime}-note.abovevtt`,"text/plain");
	                                
	                            $(".import-loading-indicator").remove();        
	                        }
	                        let exportNoteChapters = function(chapterId, chaptertoExport){


	                            for(let i = 0; i<self.chapters.length; i++){
									const currChapter = self.chapters[i];
	                                if(currChapter.parentID == chapterId){
	                                   exportNoteChapters(currChapter.id, chaptertoExport);
	                                   chaptertoExport.push(currChapter);
	                                }
	                            }
	                        };

	                        let notesToExport = function(chapters, notes){
	                        	for(let k in chapters){
	                                for(let j in chapters[k].notes){
	                                	let noteId = chapters[k].notes[j];
	                                	notes[noteId] = self.notes[chapters[k].notes[j]];
	                                }
	                            }
	                        }
	                        let currentChapter = {...window.JOURNAL.chapters[i]};
	                        delete currentChapter.parentID;
	                        let chaptersArray = [currentChapter];
	                        exportNoteChapters(window.JOURNAL.chapters[i].id, chaptersArray)
	                       	
	                        
	                        let notesObject = {};
	                        notesToExport(chaptersArray, notesObject);

	                       

	                        folder_export(notesObject, chaptersArray);
	                      
	                    }
	                };
	                
	                menuItems["delete"] = {
	                    name: "Delete",
	                    callback: function(itemKey, opt, originalEvent) {
                        	if(confirm("Delete this chapter and all the contained notes?")){
                        		
                        		for(let k=0;k<currChapter.notes.length;k++){
									let nid=currChapter.notes[k];
									delete self.notes[nid];
								}
								
								self.chapters = self.chapters.filter(d => d.id != currChapter.id)
								
								$(element).closest('.folder').find('.folder').each(function(){
									let folderId = $(this).attr('data-id');
									let chapter = self.chapters.filter(d => d.id == folderId)[0];


									for(let k=0;k<chapter.notes.length;k++){
										let nid=chapter.notes[k];
										delete self.notes[nid];
									}

									self.chapters = self.chapters.filter(d => d.id != folderId)

								})
								
								window.MB.sendMessage('custom/myVTT/JournalChapters',{
									chapters: self.chapters
								});
								self.persist();
								self.build_journal(searchText);
							}
	                    }
	                };

		            if (Object.keys(menuItems).length === 0) {
		                menuItems["not-allowed"] = {
		                    name: "You are not allowed to configure this item",
		                    disabled: true
		                };
		            }
		            return { items: menuItems };
		        }
		    });
			$.contextMenu({
		        selector: "#journal-panel .note-list .sidebar-list-item-row",
		        build: function(element, e) {

		            let menuItems = {};

		           	let note_id = $(element).closest('[data-id]').attr('data-id');
					let i = self.chapters.findIndex(d=>d.id==$(element).closest('.folder[data-id]').attr('data-id'));
					const currChapter = self.chapters[i];
					let note_index = currChapter.notes.indexOf(note_id)
							

		            menuItems["rename"] = {
		                name: "Rename",
		                callback: function(itemKey, opt, originalEvent) {
		                    //Convert the note title to an input field and focus it
		                    self.show_rename_input(note_id, searchText);
			            }   
	            	};   
	            	if(!self.notes[note_id].ddbsource){
		            	menuItems["copyLink"] = {
			                name: "Copy Tooltip Link",
			                callback: function(itemKey, opt, originalEvent) {
			                	const copyLink = `[note]${note_id};${self.notes[note_id].title}[/note]`
			                    navigator.clipboard.writeText(copyLink);
								showTempMessage('Note tooltip link copied to clipboard');
				            }   
		            	};   
		            	menuItems["copyEmbed"] = {
			                name: "Copy Embed Tags",
			                callback: function(itemKey, opt, originalEvent) {
			                	const copyLink = `[note embed]${note_id};${self.notes[note_id].title}[/note]`
			                    navigator.clipboard.writeText(copyLink);
								showTempMessage('Note embed link copied to clipboard');
				            }   
		            	};
	            	}
	            	
            		menuItems['export'] = {
            	        name: "Export Note",
            	        callback: function (itemKey, opt, e) {
      
            	            let note_export = function(notes, chapters) {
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
            	                let datetime = `${currentdate.getFullYear()}-${(currentdate.getMonth()+1)}-${currentdate.getDate()}`
            	             
            	                DataFile.notes = notes;
            	                DataFile.journalchapters = chapters;
            	                download(b64EncodeUnicode(JSON.stringify(DataFile,null,"\t")),`${window.CAMPAIGN_INFO.name}-${datetime}-note.abovevtt`,"text/plain");
            	                    
            	                $(".import-loading-indicator").remove();        
            	            }

            	            let exportNote = {};
            	            exportNote[note_id] = self.notes[note_id];

            	            let currentChapter = {...window.JOURNAL.chapters[i]};
	                        delete currentChapter.parentID;
	                        let chapterToExport = [currentChapter];
	                        

            	            note_export(exportNote, chapterToExport);
            	          
            	        }
            	    };
	                
	                menuItems["delete"] = {
	                    name: "Delete",
	                    callback: function(itemKey, opt, originalEvent) {
                        	if(confirm("Delete this note?")){
                        		noisy_log("deleting note_index"+note_index);
                        		currChapter.notes.splice(note_index,1);
                        		delete self.notes[note_id];
                        		self.build_journal(searchText);
                        		self.persist();
                        		window.MB.sendMessage('custom/myVTT/JournalChapters', {
                        			chapters: self.chapters
                        		});
                        	}
	                    }
	                };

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
	}
	track_ability(key, updatedValue, noteId) {
		if (window.JOURNAL.notes[noteId].abilityTracker === undefined) {
			window.JOURNAL.notes[noteId].abilityTracker = {};
		}
		const asNumber = parseInt(updatedValue);
		window.JOURNAL.notes[noteId].abilityTracker[key] = asNumber;
		window.JOURNAL.persist();
		debounceSendNote(noteId, window.JOURNAL.notes[noteId]);	
	}
	addTrackedInputs(target, id = {noteId: undefined, token: undefined}){
		let numberFound = target.attr('data-number');
		let spellName = target.attr('data-spell').trim();
		const remainingText = target.hasClass('perday') ? 'uses remaining' : target.hasClass('each') ? '' : `${spellName} slots remaining`
		const {noteId, token} = id;


		const partyLootTable = target.closest('.party-item-table');
		if(partyLootTable.length>0){
			const rowNumber = target.closest('tr').index();
			spellName = `${spellName}-${rowNumber}`;
		}
		
		if(token && token.options.abilityTracker?.[spellName] >= 0){
			numberFound = token.options.abilityTracker[spellName]
		}
		else if(token){
			token.track_ability(spellName, numberFound)
		}
		else if(noteId && window.JOURNAL.notes[noteId].abilityTracker?.[spellName] >= 0) {
			numberFound = window.JOURNAL.notes[noteId].abilityTracker[spellName]
		}
		else {
			window.JOURNAL.track_ability(spellName, numberFound, noteId);
		}
		
		const trackerTarget = token || window.JOURNAL.notes[noteId];
		const trackFunction = noteId && !token ? window.JOURNAL.track_ability : undefined;
		const playerDisabled = target.hasClass('player-disabled');
		let input = createCountTracker(trackerTarget, spellName, numberFound, remainingText, "", trackFunction, noteId);
		if (!window.DM && playerDisabled) {
			input.prop('disabled', true);
		}
		
		if (partyLootTable.length > 0) {
			if (partyLootTable.hasClass('shop') && numberFound > 0) {
				target.closest('tr').find('td>.item-quantity-take-input').val(1);
			}
			else {
				target.closest('tr').find('td>.item-quantity-take-input').val(numberFound);
			}
		}
		target.find('p').remove();
		target.after(input)

		const parentLink = input.closest('a');
		if (parentLink.length > 0) {
			parentLink.on('click', function (e) {
				if (e.target === input[0]) {
					e.preventDefault();
					e.stopPropagation();
				}
			});
		};
	}

	
	positionNotePins(id, note_text){
		let pins = $(note_text).find(`.note-pin`);

		if(pins.length == 0)
			return;

		pins.each(function(){
			const pinId = $(this).attr('data-id');
			let noteText = $(this).attr('data-text');
			const label = $(this).attr('data-label');
			let noteTitle = (typeof label == 'string' && label != '') ? label : 'pin';
			

			let noteId = $(this).attr('data-note');
			if(noteId.replace(/[-+*&<>]/gi, '') == noteText.replace(/[-+*&<>\s]/gi, '')){
				noteId = Object.keys(window.JOURNAL.notes).filter(d=> window.JOURNAL.notes[d]?.title?.trim()?.toLowerCase()?.replace(/[-+*&<>\s]/gi, '')?.includes(noteText?.trim()?.toLowerCase()?.replace(/[-+*&<>\s]/gi, '')))[0]
			}
		
			if(window.JOURNAL.notes[noteId] != undefined){
				noteText = window.JOURNAL.notes[noteId].text;
				noteTitle = window.JOURNAL.notes[noteId].title;
			}

			

			let noteHover = `<div>
				<div class="tooltip-header">
		       	 	<div class="tooltip-header-icon">
		            
			        	</div>
			        <div class="tooltip-header-text">
			            ${noteTitle}
			        </div>
			        <div class="tooltip-header-identifier tooltip-header-identifier-condition">
			           Note
			        </div>
	    		</div>
		   		<div class="tooltip-body note-text">
			        <div class="tooltip-body-description">
			            <div class="tooltip-body-description-text note-text">
			                ${noteText}
			            </div>
			        </div>
			    </div>
			</div>`
			if(window.JOURNAL.notes[id].pins != undefined && window.JOURNAL.notes[id].pins[pinId] != undefined){
				const left = window.JOURNAL.notes[id].pins[pinId].x
				const top = window.DM ? window.JOURNAL.notes[id].pins[pinId].y : `${parseFloat(window.JOURNAL.notes[id].pins[pinId].y) - 43}px`;

				$(this).css({
					'left': left,
					'top': top
				})
			}
			if(window.DM){
				$(this).draggable({
					containment: `div.note[data-id='${id}']`,
					start: function(){
						clearTimeout(hoverNoteTimer)
						remove_tooltip(500);
					},
					stop: function () {
						if(window.JOURNAL.notes[id].pins == undefined){
							window.JOURNAL.notes[id].pins = {};
						}
						window.JOURNAL.notes[id].pins[pinId] = {
							x: $(this).css('left'),
							y: $(this).css('top')
						}	
						window.JOURNAL.persist();
						debounceSendNote(id, window.JOURNAL.notes[id])
					}
				})
			}
			let hoverNoteTimer;
			$(this).on({
					'mouseover': function(e){
						hoverNoteTimer = setTimeout(function () {
			            	build_and_display_sidebar_flyout(e.clientY, async function (flyout) {
								setup_tooltip_flyout(flyout, noteHover, ['note-flyout'], e, {id: noteId})
					        });
			        	}, 500);		
					
					},
					'mouseout': function(e){
						clearTimeout(hoverNoteTimer)
						remove_tooltip(500);
					},
					'dblclick': function(e){
						if(window.JOURNAL.notes[noteId] != undefined){
							window.JOURNAL.display_note(noteId);
						}
					}
			
			    });


		})
	}
	/** For saving statblocks and updating between dms and players required
	* @param {string} id the note id
	* @param {Object} note_text is the note body
	* @param {Object} note_container is the main container holding the statblock. This is different based on if we display it from a token or note
	* @param {Object} options  extra config data
	* @param {String|undefined} options.tokenId id of token if the statblock was openned from a token
	* @param {Boolean|undefined} options.forceSave forces saving of the note even if no changes found in text
	* @param {Boolean|undefined} options.rescanStatBlock reruns any autoformatting we do to statblocks */
	persistStatBlockContent = (id, note_text, note_container, options = { tokenId: undefined, forceSave: false, rescanStatBlock: true }) => {
		const { tokenId, forceSave, rescanStatBlock } = options;
		const closestNote = note_text.clone(true, true);
		const avttImages = closestNote.find('img[data-src*="above-bucket-not-a-url"]');
		avttImages.attr('src', '');
		avttImages.attr('href', '');
		closestNote.find('a:empty, button:empty, .add-table-row, .table-row-drag-handle, .header-spacer, .avtt-equipment-weight-total, .dnd-sheet-block-copy-button, .dnd-sheet-block-delete-button, .dnd-sheet-block-drag-handle, .injected-input, .added-input-desc, .avtt-statblock-buffs, .avtt-note-roll-buff-pins, .spell-tooltip>svg.ritual-icon-svg').remove();
		closestNote.find('.avtt-dnd-sheet-block').removeClass('avtt-dnd-sheet-block');
		closestNote.find('[data-avtt-block-positioned]').each(function(){
			this.style.removeProperty('position');
			this.removeAttribute('data-avtt-block-positioned');
		});
		closestNote.find('.dnd-sheet [contenteditable] div:not([class]):not([id]):empty').remove();
		const noteButtons = closestNote.find('button');
		noteButtons.replaceWith((i, innerHTML)=>{
			const command = noteButtons[i].getAttribute('data-slash-command');
			if(command){
				innerHTML = `[roll]${command}[/roll]`
			}
			return innerHTML;
		})
		closestNote.find('.abovevtt-slash-command-journal').replaceWith((i, innerHTML) =>{
			return innerHTML;
		})
		closestNote.find('.dnd-sheet [contenteditable="true"]').each(function(){
			if(this.childNodes.length === 1 && this.firstElementChild?.nodeName === 'BR'){
				this.replaceChildren(this.ownerDocument.createTextNode('\u200B'));
			}
		});
		const customTrackers = closestNote.find('.avtt-custom-tracker');
		customTrackers.replaceWith((i, innerHTML) =>{
			const trackerVal = customTrackers[i].getAttribute('data-number');
			const trackerId = customTrackers[i].getAttribute('data-spell');
			const previousSpan = $(customTrackers[i]).prev('span');
			let text;
			if(previousSpan.text() == trackerId){
				previousSpan.remove();
				text = trackerId;
			}
			innerHTML = `[track${text ? '' : ` id=${trackerId}`}]${`${text ?? ''}${trackerVal}`.trim()}[/track]`;
			return innerHTML;
		});
		closestNote.find('.image').remove();
		closestNote.find('[style=""]').removeAttr('style');
  		closestNote.find('[class=""]').removeAttr('class');
		closestNote.find('[data-avtt-suggestion-type]').removeAttr('data-avtt-suggestion-type');
		closestNote.find('[data-avtt-block-sort-group]').removeAttr('data-avtt-block-sort-group');
		closestNote.find('[data-avtt-equipment-sort-group]').removeAttr('data-avtt-equipment-sort-group');
		let sanitizedHTML = basic_sanitize_html(closestNote[0].innerHTML).replaceAll(/\[(\/)?spell\]/gi, `[$1spell]`).replaceAll(/\[(\/)?magicitem\]/gi, `[$1magicItem]`)
		const changes = forceSave || $(sanitizedHTML).text().replace(/[\s\n\r]/gi, '') != $(this.notes[id].text).text().replace(/[\s\n\r]/gi, '');
		if(changes){
			if(tokenId){		
				if(window.TOKEN_OBJECTS[tokenId]){
					setPcTemplateStats(closestNote.find('.dnd-sheet'), window.TOKEN_OBJECTS[tokenId].options);
					window.TOKEN_OBJECTS[tokenId].place();
				}
				if(window.all_token_objects[tokenId]){
					setPcTemplateStats(closestNote.find('.dnd-sheet'), window.all_token_objects[tokenId].options);
				    window.all_token_objects[tokenId].sync();
				}
			}
			this.notes[id].text = sanitizedHTML;
			this.notes[id].plain = '';
			window.JOURNAL.setPersistTimeout();
			debounceSendNote(id, this.notes[id], tokenId, note_container);
			if(rescanStatBlock){
				debounceRescanStatBlock(note_container, id, tokenId);
			}
		}
	};
	/**Downloads PC template statblock as an offline sheet that can be reuploaded with changes later.
	 * @param {string} id is the note id we want to download */
	downloadStatBlock = (id, token) => {
		build_import_loading_indicator('Preparing Export File');

		const currentdate = new Date(); 
		const datetime = `${currentdate.getFullYear()}-${(currentdate.getMonth()+1)}-${currentdate.getDate()}`
		const santizedHtml = basic_sanitize_html(window.JOURNAL.notes[id].text);
		let html = $(`${santizedHtml}`);
		if(token){
			sync_pc_template(token, html);
		}
		html.find('.injected-input, .added-input-desc, .avtt-equipment-weight-total').remove();
		html.find('.add-input:not(.avtt-custom-tracker)').replaceWith((i, innerHtml) => {
			return innerHtml;
		})
		this.translateHtmlAndBlocks(html).then(()=>{
			this.add_journal_tooltip_targets(html);
			html.find('a').attr('contenteditable', 'false');
			html.find('.add-input').each(function(){window.JOURNAL.addTrackedInputs($(this), {noteId: id})})
			html.find('.abovevtt-slash-command-journal').replaceWith((i, innerHTML) =>{
				return `[roll]${innerHTML}[/roll]`;
			})
			html = `<style id='contentStyles'>
				${this.content_styles()}			
				.custom-stat{
					color: --var(--pc-template-text-color, #111) !important;
					border: none !important;
				}
				.ignore-abovevtt-formating{
					border: none !important;
				}   		   
			</style>
			<script>
				window.addEventListener("click", (e) => {
					if (e.target && e.target.nodeName === 'INPUT' && e.target.type === 'checkbox') {				
						if (e.target.checked) {
							e.target.setAttribute('checked', 'checked');
						} else {
							e.target.removeAttribute('checked');
						}
					}

				});
				window.addEventListener('input', (e) => {
					if (e.target && e.target.nodeName === 'INPUT' && e.target.type === 'number') {
					   e.target.setAttribute('value', e.target.value);
					}
				});
			</script>
			${html[0].outerHTML}			
			<script>
				let draggedTableRow = null;
				let draggedTable = null;
				let draggedEquipmentField = null;
				function setupTemplateBlocks(){
					let draggedBlock = null;
					const iconSvg = {
						drag: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg>',
						copy: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor" aria-hidden="true"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>',
						delete: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5-1-1h-5l-1 1H5v2h14V4z"/></svg>'
					};
					const controlStyle = 'display:none !important;position:absolute !important;top:3px;z-index:10;width:20px;height:20px;box-sizing:border-box;overflow:hidden;padding:1px;border:1px solid #ddd;border-radius:3px;background:#222;color:#fff;line-height:16px;';
					const setup = () => {
						document.querySelectorAll('.dnd-sheet .section-title').forEach(title => {
							title.contentEditable = 'true';
							title.parentElement.classList.add('avtt-dnd-sheet-block');
						});
						document.querySelectorAll('.dnd-sheet .hp-box').forEach(block => block.classList.add('avtt-dnd-sheet-block'));
						const columns = [...new Set(Array.from(document.querySelectorAll('.dnd-sheet .avtt-dnd-sheet-block')).map(block => block.parentElement))];
						columns.forEach(column => {
							Array.from(column.children).filter(block => block.matches('.avtt-dnd-sheet-block')).forEach(block => {
								block.style.position = 'relative';
								if (!block.dataset.avttBlockControlsBound) {
									block.dataset.avttBlockControlsBound = 'true';
									block.addEventListener('mouseenter', () => block.querySelectorAll(':scope > .dnd-sheet-block-drag-handle, :scope > .dnd-sheet-block-copy-button, :scope > .dnd-sheet-block-delete-button').forEach(control => control.style.setProperty('display', 'inline-flex', 'important')));
									block.addEventListener('mouseleave', () => block.querySelectorAll(':scope > .dnd-sheet-block-drag-handle, :scope > .dnd-sheet-block-copy-button, :scope > .dnd-sheet-block-delete-button').forEach(control => control.style.setProperty('display', 'none', 'important')));
								}
								if (!block.querySelector(':scope > .dnd-sheet-block-drag-handle')) {
									const dragHandle = document.createElement('button');
									dragHandle.type = 'button';
									dragHandle.className = 'dnd-sheet-block-drag-handle';
									dragHandle.contentEditable = 'false';
									dragHandle.draggable = true;
									dragHandle.title = 'Drag block';
									dragHandle.setAttribute('aria-label', 'Drag block');
									dragHandle.style.cssText = controlStyle + 'right:52px;cursor:grab;';
									dragHandle.innerHTML = iconSvg.drag;
									block.append(dragHandle);
								}
								if (!block.querySelector(':scope > .dnd-sheet-block-copy-button')) {
									const copyButton = document.createElement('button');
									copyButton.type = 'button';
									copyButton.className = 'dnd-sheet-block-copy-button';
									copyButton.contentEditable = 'false';
									copyButton.title = 'Copy block';
									copyButton.setAttribute('aria-label', 'Copy block');
									copyButton.style.cssText = controlStyle + 'right:28px;';
									copyButton.innerHTML = iconSvg.copy;
									copyButton.addEventListener('click', () => {
										const copy = block.cloneNode(true);
									copy.querySelector(':scope > .dnd-sheet-block-copy-button')?.remove();
									copy.querySelector(':scope > .dnd-sheet-block-delete-button')?.remove();
									copy.querySelector(':scope > .dnd-sheet-block-drag-handle')?.remove();
									[copy, ...copy.querySelectorAll('[data-avtt-block-controls-bound], [data-avtt-block-drop-bound], [data-avtt-row-handle-bound], [data-avtt-row-drag-bound], [data-avtt-row-drop-bound]')].forEach(element => {
										element.removeAttribute('data-avtt-block-controls-bound');
										element.removeAttribute('data-avtt-block-drop-bound');
										element.removeAttribute('data-avtt-row-handle-bound');
										element.removeAttribute('data-avtt-row-drag-bound');
										element.removeAttribute('data-avtt-row-drop-bound');
									});
									block.after(copy);
									setup();
									document.querySelectorAll('.dnd-sheet .equipment-field table').forEach(setupDraggableTableRows);
									});
									block.append(copyButton);
								}
								if (!block.querySelector(':scope > .dnd-sheet-block-delete-button')) {
									const deleteButton = document.createElement('button');
									deleteButton.type = 'button';
									deleteButton.className = 'dnd-sheet-block-delete-button';
									deleteButton.contentEditable = 'false';
									deleteButton.title = 'Delete block';
									deleteButton.setAttribute('aria-label', 'Delete block');
									deleteButton.style.cssText = controlStyle + 'right:4px;';
									deleteButton.innerHTML = iconSvg.delete;
									deleteButton.addEventListener('click', () => {
										if (window.confirm('Delete this block?')) block.remove();
									});
									block.append(deleteButton);
								}
							});
							if (!column.dataset.avttBlockDropBound) {
								column.dataset.avttBlockDropBound = 'true';
								column.addEventListener('dragover', event => {
									if (!draggedBlock) return;
									event.preventDefault();
									const sibling = Array.from(column.children).filter(block => block.matches('.avtt-dnd-sheet-block') && block !== draggedBlock)
										.find(block => event.clientY < block.getBoundingClientRect().top + block.offsetHeight / 2);
									column.insertBefore(draggedBlock, sibling || null);
								});
							}
						});
					};
					document.addEventListener('dragstart', event => {
						const handle = event.target.closest?.('.dnd-sheet-block-drag-handle');
						const block = handle?.parentElement;
						if (!block?.matches('.avtt-dnd-sheet-block')) return;
						draggedBlock = block;
						block.classList.add('dnd-sheet-block-dragging');
						event.dataTransfer.effectAllowed = 'move';
					});
					document.addEventListener('dragend', () => {
						draggedBlock?.classList.remove('dnd-sheet-block-dragging');
						draggedBlock = null;
					});
					setup();
				}
				setupTemplateBlocks();
				function setupDraggableTableRows(table){
					const tbody = table.querySelector('tbody');
					const rowsContainer = tbody ? tbody : table;
					const directRows = rowsContainer.querySelectorAll(':scope > tr');
					const equipmentField = table.closest('.equipment-field');
					const isEquipmentTable = equipmentField !== null;

					if (directRows.length > 1 || isEquipmentTable) {
						directRows.forEach(row => {
							if (!row.querySelector(':scope > .table-row-drag-handle')) {
								const handleCell = document.createElement('td');
								handleCell.className = 'table-row-drag-handle';
								handleCell.setAttribute('contenteditable', 'false');
								handleCell.setAttribute('aria-hidden', 'true');
								handleCell.textContent = '⋮⋮';
								row.prepend(handleCell);
							}
						});
						const firstTh = table.querySelector('th');
						if (firstTh) {
							const header = firstTh.parentElement.parentElement;
							header.querySelectorAll(':scope > tr').forEach(row => {
								if (!row.querySelector(':scope > .header-spacer')) {
									const handleCell = document.createElement('th');
									handleCell.className = 'header-spacer';
									handleCell.setAttribute('aria-hidden', 'true');
									row.prepend(handleCell);
								}
							});
						}
						rowsContainer.querySelectorAll(':scope > tr').forEach(row => {
							row.setAttribute('draggable', 'false');

							const handle = row.querySelector(':scope > .table-row-drag-handle');
							if (handle && !handle.dataset.avttRowHandleBound) {
								handle.dataset.avttRowHandleBound = 'true';
							handle.style.cursor = 'grab';
							
							handle.addEventListener('mousedown', () => {
								row.setAttribute('draggable', 'true');
							});
							
							handle.addEventListener('mouseup', () => {
								row.setAttribute('draggable', 'false');
							});
							}

							if (row.dataset.avttRowDragBound) return;
							row.dataset.avttRowDragBound = 'true';
							row.addEventListener('dragstart', (e) => {
							draggedTableRow = row;
							draggedTable = table;
							draggedEquipmentField = equipmentField;
							e.dataTransfer.effectAllowed = 'move';
							});

							row.addEventListener('dragend', () => {
							row.setAttribute('draggable', 'false');
							draggedTableRow = null;
							draggedTable = null;
							draggedEquipmentField = null;
							});
						});
						if (!rowsContainer.dataset.avttRowDropBound) {
							rowsContainer.dataset.avttRowDropBound = 'true';
							rowsContainer.addEventListener('dragover', (e) => {
								if (!draggedTableRow) return;
								if (draggedEquipmentField ? !isEquipmentTable : draggedTable !== table) return;
								e.preventDefault();
								e.dataTransfer.dropEffect = 'move';
								const targetRow = e.target.closest('tr');
								if (!targetRow || targetRow.parentElement !== rowsContainer || draggedTableRow === targetRow) {
									if (!targetRow) rowsContainer.appendChild(draggedTableRow);
									return;
								}
								const rect = targetRow.getBoundingClientRect();
								rowsContainer.insertBefore(draggedTableRow, e.clientY < rect.top + rect.height / 2 ? targetRow : targetRow.nextSibling);
							});
						}
					}
				}			
				document.addEventListener('paste', (e) => {
					if (!e.target?.closest?.('[contenteditable="true"]')) return;
					e.preventDefault();
					const text = (e.originalEvent?.clipboardData || e.clipboardData || window.clipboardData).getData('text/plain');
					document.execCommand('insertText', false, text);
				});
				document.querySelectorAll('input').forEach((el) => {
					el.addEventListener('input change', (e) => {
						e.target.style.width = (e.target.value.length + 4) + 'ch';
					});
				});
				document.addEventListener('keydown', (e) => {
					if (e.key !== 'Enter' || e.defaultPrevented) return;
					if (!e.target?.closest?.('[contenteditable="true"]')) return;
					const selection = window.getSelection();
					if (!selection || selection.rangeCount === 0) return;
					// left to the browser this wraps the rest of the field in new divs, which rewrites the sheet's structure
					e.preventDefault();
					const range = selection.getRangeAt(0);
					range.deleteContents();
					const lineBreak = document.createElement('br');
					const caretAnchor = document.createTextNode('\u200B');
					range.insertNode(lineBreak);
					lineBreak.parentNode.insertBefore(caretAnchor, lineBreak.nextSibling);
					range.setStart(caretAnchor, caretAnchor.nodeValue.length);
					range.collapse(true);
					selection.removeAllRanges();
					selection.addRange(range);
				});
				document.querySelectorAll('table').forEach((table) => {
					
					if (table.nextElementSibling?.classList.contains('add-table-row')) return;

					const addTableRowButton = document.createElement('button');
					addTableRowButton.className = 'add-table-row';
					addTableRowButton.type = 'button';
					addTableRowButton.textContent = '+';
					table.insertAdjacentElement('afterend', addTableRowButton);
					setupDraggableTableRows(table);	
				});

				function updateEquipmentWeightTotals(){
					document.querySelectorAll('.equipment-field table').forEach((table) => {
						const headers = Array.from(table.querySelectorAll('thead th')).filter((th) => !th.classList.contains('header-spacer'));
						const weightIndex = headers.findIndex((th) => th.textContent.trim().toLowerCase().startsWith('weight'));
						if (weightIndex === -1) return;
						let total = 0;
						table.querySelectorAll('tbody tr').forEach((row) => {
							const cells = Array.from(row.children).filter((cell) => cell.tagName === 'TD' && !cell.classList.contains('table-row-drag-handle'));
							const weight = parseFloat((cells[weightIndex]?.textContent || '').replace(/[^0-9.\-]/g, ''));
							if (!isNaN(weight)) total += weight;
						});
						const header = headers[weightIndex];
						header.querySelector('.avtt-equipment-weight-total')?.remove();
						const totalSpan = document.createElement('span');
						totalSpan.className = 'avtt-equipment-weight-total';
						totalSpan.contentEditable = 'false';
						totalSpan.textContent = ' ' + (Math.round(total * 100) / 100) + ' lb';
						header.append(totalSpan);
					});
				}
				updateEquipmentWeightTotals();
				document.addEventListener('input', (e) => {
					if (!e.target?.closest?.('.equipment-field')) return;
					updateEquipmentWeightTotals();
				});

				document.addEventListener('click', (e) => {
					if (e.target && e.target.nodeName === 'INPUT' && e.target.closest('a')){
						e.preventDefault();
					 	e.stopPropagation();
					}
						
					const addButton = e.target.closest('.add-table-row');
					if (addButton) {
						e.preventDefault();
						const table = addButton.previousElementSibling;
						if (!table || table.tagName.toLowerCase() !== 'table') return;

						const rowContainer = table.tBodies[0] || table;
						const lastRow = rowContainer.rows[rowContainer.rows.length - 1];
						if (!lastRow) return;

						const newRow = lastRow.cloneNode(true);
						newRow.querySelectorAll('td:not(.table-row-drag-handle), th').forEach((cell) => {
							cell.innerHTML = '';
						});

						rowContainer.appendChild(newRow);
						setupDraggableTableRows(table);
					}
					const profCheck = e.target.closest('.prof-checkbox');
					if(profCheck){
						e.preventDefault();
						const state = profCheck.dataset.state;
						const newState = (parseInt(state) + 1) % 4;
						profCheck.dataset.state = newState;
					}
				});

				
				function pcTemplateFocusTarget(sheetEl){
					const targets = [];
					sheetEl.querySelectorAll('td, th, [contenteditable]:not(a)').forEach((el) => {
						if (el.classList.contains('table-row-drag-handle') || el.classList.contains('header-spacer') || el.classList.contains('add-table-row')) {
							return;
						}
						if (el.offsetParent === null) {
							return; // hidden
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

				function placeCaretAtStart(el){
					if (typeof el.focus === 'function') {
						el.focus();
					}
					const range = document.createRange();
					range.setStart(el, 0);
					range.collapse(true);
					const selection = window.getSelection();
					selection.removeAllRanges();
					selection.addRange(range);
				}

				document.addEventListener('keydown', (e) => {
					if (e.key !== 'Tab') return;
					const selection = window.getSelection();
					if (!selection || selection.rangeCount === 0) return;
					let anchorEl = selection.anchorNode;
					if (anchorEl && anchorEl.nodeType === Node.TEXT_NODE) {
						anchorEl = anchorEl.parentElement;
					}
					if (!anchorEl) return;
					const sheet = anchorEl.closest('.dnd-sheet');
					if (!sheet) return; 
					const current = anchorEl.closest('td, th') || anchorEl.closest('[contenteditable]:not(a)');
					if (!current) return;
					const targets = pcTemplateFocusTarget(sheet);
					const currentIndex = targets.indexOf(current);
					if (currentIndex === -1) return;
					const nextIndex = (currentIndex + (e.shiftKey ? -1 : 1) + targets.length) % targets.length;
					e.preventDefault();
					placeCaretAtStart(targets[nextIndex]);
				});
			</script>`;
			download(html,`${window.CAMPAIGN_INFO.name}-${datetime}-pctemplate.html`,"text/html");
				
			$(".import-loading-indicator").remove();        
		})
	}
	getNotePopoutName(id){
		return this.notes[id].title.replace(/(\r\n|\n|\r)/gm, "").trim();
	}
	getDisplayedNoteText(noteContainer, noteText){
		const currentNoteText = $(noteContainer).find('.avtt-stat-block-container, .note-text').first();
		return currentNoteText.length > 0 ? currentNoteText : $(noteText);
	}
	bindDisplayedNoteEvents(id, note, note_text, note_container){
		const self = this;
		note.off('click').on('click', '.tooltip-hover[href*="https://www.dndbeyond.com/sources/dnd/"], .int_source_link ', function (event) {
			event.preventDefault();
			event.stopPropagation();
			event.stopImmediatePropagation();
			render_source_chapter_in_iframe(event.target.href);
		});
		self.bindDndSheetTemplateEvents(id, note_text, note_container);
	}
	getDndSheetCellSuggestionItems(suggestionType, searchText){
		const normalize = (value) => `${value ?? ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
		const removeSpecial = (value) => normalize(value).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
		const normalizedSearch = normalize(searchText);
		const normalizedSearchAlphanumeric = removeSpecial(searchText);
		const searchHasSpecialChars = normalizedSearch !== normalizedSearchAlphanumeric;
		const normalizedSearchCondensed = normalizedSearchAlphanumeric.replace(/\s+/g, '');
		if(normalizedSearch.length < 2)
			return [];
		const isLegacy = !get_avtt_setting_value('2024Tooltips');
		let suggestions = [];
		if(window.ITEMS_CACHE != undefined && suggestionType != 'spellcasting'){
			suggestions = suggestions.concat(window.ITEMS_CACHE
				.filter(item => (isLegacy || item.isLegacy == isLegacy) || item.isHomebrew)
				.map(item => ({
					rarity: item.rarity,
					name: item.name,
					type: item.magic ? 'Magic Item' : item.filterType || 'Item',
					color: item.magic ? 'var(--compendium-magic-item-tooltip,#0f5cbc)' : 'var(--compendium-item-tooltip,#774521)',
					match: normalize(item.name),
					matchAlphanumeric: removeSpecial(item.name),
					matchCondensed: removeSpecial(item.name).replace(/\s+/g, ''),
					isLegacy: item.isLegacy,
					raw: item
				})));
		}
		if((suggestionType == 'attack' || suggestionType == 'spellcasting') && window.SPELLS_CACHE != undefined){
			suggestions = suggestions.concat(window.SPELLS_CACHE
				.filter(spell => (isLegacy || spell.definition?.isLegacy == isLegacy))
				.map(spell => ({
					name: spell.definition.name,
					type: 'Spell',
					color: 'var(--compendium-spell-tooltip,#704cd9)',
					match: normalize(spell.definition.name),
					matchAlphanumeric: removeSpecial(spell.definition.name),
					matchCondensed: removeSpecial(spell.definition.name).replace(/\s+/g, ''),
					isLegacy: spell.definition.isLegacy,
					raw: spell.definition
				})));
		}
		const seen = new Set();
		const searchWords = normalizedSearchAlphanumeric.split(/\s+/).filter(w => w.length > 0);
		
		return suggestions
			.filter(suggestion => {
				if(!suggestion.name) return false;
				
				const allWordsMatch = searchWords.every(word => 
					suggestion.matchAlphanumeric.includes(word)
				);
				
				if(allWordsMatch) return true;
				
				return suggestion.matchAlphanumeric.includes(normalizedSearchAlphanumeric) ||
					   (searchHasSpecialChars && suggestion.match.includes(normalizedSearch)) ||
					   (normalizedSearchCondensed.length >= 2 && suggestion.matchCondensed.includes(normalizedSearchCondensed));
			})
			.sort((a, b) => {
				const aConsecutiveStart = a.matchAlphanumeric.startsWith(normalizedSearchAlphanumeric);
				const bConsecutiveStart = b.matchAlphanumeric.startsWith(normalizedSearchAlphanumeric);
				
				if(aConsecutiveStart != bConsecutiveStart)
					return aConsecutiveStart ? -1 : 1;
				
				if(!aConsecutiveStart) {
					const aWordsInOrder = searchWords.filter((word, idx) => {
						const prevWord = idx === 0 ? '' : searchWords[idx - 1];
						const prevIdx = a.matchAlphanumeric.indexOf(prevWord);
						const currentIdx = a.matchAlphanumeric.indexOf(word, prevIdx + prevWord.length);
						return currentIdx !== -1;
					}).length;
					const bWordsInOrder = searchWords.filter((word, idx) => {
						const prevWord = idx === 0 ? '' : searchWords[idx - 1];
						const prevIdx = b.matchAlphanumeric.indexOf(prevWord);
						const currentIdx = b.matchAlphanumeric.indexOf(word, prevIdx + prevWord.length);
						return currentIdx !== -1;
					}).length;
					
					if(aWordsInOrder != bWordsInOrder)
						return bWordsInOrder - aWordsInOrder;
				}
				
				if(aConsecutiveStart && bConsecutiveStart) {
					const aMatchQuality = normalizedSearchAlphanumeric.length / a.matchAlphanumeric.length;
					const bMatchQuality = normalizedSearchAlphanumeric.length / b.matchAlphanumeric.length;
					if(Math.abs(aMatchQuality - bMatchQuality) > 0.01)
						return bMatchQuality - aMatchQuality;
				}
				
				return a.name.localeCompare(b.name);
			})
			.filter(suggestion => {
				const key = `${suggestion.type}:${suggestion.name}:${suggestion.isLegacy}`.toLowerCase();
				if(seen.has(key))
					return false;
				seen.add(key);
				return true;
			})
			.slice(0, 8);
	}

	getRandomItemSuggestions(rarity, itemType){
		if(window.ITEMS_CACHE == undefined)
			return [];
		const isLegacy = !get_avtt_setting_value('2024Tooltips');
		const normalizedRarity = rarity ? rarity.toLowerCase().trim() : undefined;
		const normalizedItemType = itemType ? itemType.toLowerCase().trim() : undefined;
		const pool = window.ITEMS_CACHE.filter(item => ((isLegacy || item.isLegacy == isLegacy) || item.isHomebrew)
			&& (!normalizedRarity || item.rarity?.toLowerCase().trim() == normalizedRarity)
			&& (!normalizedItemType || (item.filterType || '').toLowerCase().trim() == normalizedItemType));
		const shuffled = [...pool];
		for(let i=shuffled.length-1; i>0; i--){
			const j = Math.floor(Math.random() * (i + 1));
			[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
		}
		return shuffled.slice(0, 8).map(item => ({
			rarity: item.rarity,
			name: item.name,
			type: item.magic ? 'Magic Item' : item.filterType || 'Item',
			color: item.magic ? 'var(--compendium-magic-item-tooltip,#0f5cbc)' : 'var(--compendium-item-tooltip,#774521)',
			isLegacy: item.isLegacy,
			raw: item
		}));
	}
	/**
	 * Builds the HTML for a tooltip link for the given item.
	 * @param {Object} item - The item for which to build the tooltip link. From window.ITEMS_CACHE or window.SPELLS_CACHE.
	 * @returns {string} The HTML string for the tooltip link.
	 */
	buildTooltipLinkHtml(item){
		if(!item)
			return '';

		const rawItem = item.raw || item;
		const text = rawItem.name;
		const itemId = `${rawItem.id}-${text.replace(/[\s\/\\]/g, '-')}`;
		const filterType = (rawItem.filterType || '').toLowerCase();
		const path = item.type == 'Spell' ? 'spells' : rawItem.magic ? 'magic-items' : filterType == 'armor' ? 'armor' : filterType == 'weapon' ? 'weapons' : 'equipment';
		const href = `https://www.dndbeyond.com/${path}/${itemId}`;
		return `<a class="tooltip-hover no-border ignore-abovevtt-formating ${item.type == 'Spell' ? 'spell' : rawItem.magic  ? 'magic-item' : 'item'}-tooltip" href="${href}">${text}</a>`;
	}
	populateDndSheetSuggestionDetails(cell, suggestion){
		const rawItem = suggestion.raw || suggestion;
		const row = $(cell).closest('tr');
		if(row.length === 0)
			return;

		const isSpell = suggestion.type == 'Spell';
		const isEquipment = $(cell).closest('.equipment-block').length > 0;
		const isAttack = $(cell).closest('.attacks-field').length > 0;
		const isEmpty = targetCell => targetCell.text().replace(/[\u200B-\u200D\uFEFF]/g, '').trim() == '';
		if(isEquipment && !isSpell){
			const weightCell = $(cell).next('td');
			const quantityCell = weightCell.next('td');
			const costCell = quantityCell.next('td');
			const noteCell = costCell.next('td');
			if(isEmpty(weightCell) && rawItem.weight != undefined)
				weightCell.text(`${rawItem.weight} lb`);
			if(isEmpty(quantityCell) && rawItem.bundleSize != undefined)
				quantityCell.text(`${rawItem.bundleSize}`);
			if(isEmpty(costCell) && rawItem.cost != undefined)
				costCell.text(`${rawItem.cost}`);
			this.populateDndSheetItemNotes(noteCell, rawItem);
		} else if(isAttack){
			this.populateDndSheetItemNotes(row.find('td:last-of-type'), rawItem, isSpell);
		}
	}
	populateDndSheetItemNotes(noteCell, rawItem, isSpell = false){
		const noteText = noteCell.text().replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
		if(noteCell.length === 0 || noteText != '')
			return;
		const rawProperties = rawItem.properties ?? rawItem.weaponProperties ?? rawItem.definition?.properties;
		if(!isSpell && rawProperties != undefined){
			const properties = Array.isArray(rawProperties) ? rawProperties : `${rawProperties}`.split(',').map(name => ({name: name.trim()}));
			const propertyNames = properties.map(property => {
				const propertyName = typeof property === 'string' ? property : property.name ?? property.definition?.name;
				if(!propertyName)
					return '';
				const propertyUrl = propertyName.replace(/\s/g, '-');
				const propertyLink = `<a class="tooltip-hover wprop-tooltip" href="https://www.dndbeyond.com/weapon-properties/${propertyUrl}" aria-haspopup="true" target="_blank">${propertyName}</a>`;
				return `${propertyLink}${propertyName.toLowerCase() == 'thrown' || propertyName.toLowerCase() == 'range' ? ` (${rawItem.range}${rawItem.longRange ? `/${rawItem.longRange}` : ''})` : ''}`;
			}).filter(Boolean).join(', ');
			if(propertyNames)
				noteCell.html(propertyNames);
		} else if(isSpell && (rawItem.range ?? rawItem.rangeDescription) != undefined){
			const range = rawItem.range ?? rawItem.rangeDescription;
			if(typeof range === 'string'){
				noteCell.text(`Range ${range}`);
				return;
			}
			const aoeText = range.aoeValue && range.aoeType ? `${range.aoeValue}-foot${range.aoeType == 'Sphere' ? '-radius' : ''} ${range.aoeType}` : '';
			noteCell.text(`Range ${range.rangeValue > 0 ? `${range.rangeValue} ft.` : `${range.origin}`}${aoeText != '' ? `, ${aoeText}` : ''}`);
		}
	}
	removeDndSheetCellSuggestions(ownerDocument = document){
		$('.dnd-sheet-cell-suggestions', ownerDocument).remove();
	}
	getDndSheetCellSuggestionOptions(ownerDocument = document){
		return $('.dnd-sheet-cell-suggestions .dnd-sheet-cell-suggestion', ownerDocument);
	}
	setActiveDndSheetCellSuggestion(ownerDocument = document, activeIndex = 0){
		const options = this.getDndSheetCellSuggestionOptions(ownerDocument);
		if(options.length === 0)
			return undefined;
		const normalizedIndex = ((activeIndex % options.length) + options.length) % options.length;
		options.removeClass('is-active').attr('aria-selected', 'false');
		const activeOption = options.eq(normalizedIndex);
		activeOption.addClass('is-active').attr('aria-selected', 'true');
		const suggestionBox = activeOption.closest('.dnd-sheet-cell-suggestions')[0];
		if(suggestionBox){
			const optionElement = activeOption[0];
			const optionTop = optionElement.offsetTop;
			const optionBottom = optionTop + optionElement.offsetHeight;
			const boxTop = suggestionBox.scrollTop;
			const boxBottom = boxTop + suggestionBox.clientHeight;
			if(optionTop < boxTop){
				suggestionBox.scrollTop = optionTop;
			} else if(optionBottom > boxBottom){
				suggestionBox.scrollTop = optionBottom - suggestionBox.clientHeight;
			}
		}
		return activeOption;
	}
	moveActiveDndSheetCellSuggestion(ownerDocument = document, delta = 1){
		const options = this.getDndSheetCellSuggestionOptions(ownerDocument);
		if(options.length === 0)
			return undefined;
		const activeIndex = options.index(options.filter('.is-active').first());
		const baseIndex = activeIndex >= 0 ? activeIndex : (delta < 0 ? 0 : -1);
		return this.setActiveDndSheetCellSuggestion(ownerDocument, baseIndex + delta);
	}

	getDndSheetSuggestionCellFromEvent(event){
		const ownerDocument = event.target?.ownerDocument || document;
		const selection = ownerDocument.getSelection?.();
		let anchor = selection && selection.rangeCount > 0 ? selection.anchorNode : event.target;
		if(anchor && anchor.nodeType === Node.TEXT_NODE){
			anchor = anchor.parentElement;
		}
		const editableCell = $(anchor || event.target).closest('[contenteditable="true"]')[0];
		if(editableCell && this.getDndSheetSuggestionCommaSegment(editableCell).isSpellListLine)
			return editableCell;
		const directTarget = $(event.target).closest('[data-avtt-suggestion-type]');
		if(directTarget.length > 0)
			return directTarget[0];
		const selectionTarget = $(anchor).closest('[data-avtt-suggestion-type]');
		return selectionTarget.length > 0 ? selectionTarget[0] : undefined;
	}
	getDndSheetCellTextModel(cell){
		const ownerDocument = cell.ownerDocument || document;
		const selection = (ownerDocument.defaultView || window).getSelection?.();
		const focusNode = selection && selection.rangeCount > 0 ? selection.focusNode : undefined;
		const focusOffset = selection && selection.rangeCount > 0 ? selection.focusOffset : undefined;
		let text = '';
		let caretOffset = undefined;
		const runs = [];
		const visit = (node) => {
			if(node.nodeType === Node.TEXT_NODE){
				if(node === focusNode && caretOffset === undefined)
					caretOffset = text.length + focusOffset;
				runs.push({ node, start: text.length, end: text.length + node.nodeValue.length });
				text += node.nodeValue;
				return;
			}
			if(node.nodeName === 'BR'){
				if(node === focusNode && caretOffset === undefined)
					caretOffset = text.length;
				text += '\n';
				return;
			}
			const children = node.childNodes ? Array.from(node.childNodes) : [];
			children.forEach((child, index) => {
				if(node === focusNode && index === focusOffset && caretOffset === undefined)
					caretOffset = text.length;
				visit(child);
			});
			if(node === focusNode && focusOffset === children.length && caretOffset === undefined)
				caretOffset = text.length;
		};
		visit(cell);
		if(caretOffset === undefined || !focusNode || !cell.contains(focusNode))
			caretOffset = text.length;
		return { text, runs, caretOffset };
	}
	getDndSheetSuggestionCommaSegment(cell){
		const ownerDocument = cell.ownerDocument || document;
		const selection = (ownerDocument.defaultView || window).getSelection?.();
		let focusNode = selection && selection.rangeCount > 0 ? selection.focusNode : undefined;
		if(focusNode && focusNode.nodeType === Node.TEXT_NODE)
			focusNode = focusNode.parentElement;
		const wrappedLevel = focusNode ? $(focusNode).closest('.add-input', cell)[0] : undefined;
		const model = this.getDndSheetCellTextModel(wrappedLevel || cell);
		const { text, caretOffset } = model;
		let lineStart, lineEnd;
		if(wrappedLevel){
			lineStart = 0;
			lineEnd = text.length;
		} else {
			lineStart = text.lastIndexOf('\n', Math.max(caretOffset - 1, 0)) + 1;
			lineEnd = text.indexOf('\n', caretOffset);
			if(lineEnd === -1)
				lineEnd = text.length;
		}
		const lineText = text.slice(lineStart, lineEnd);
		const labelMatch = /At will:|Cantrips \(at will\):|(\d+\/day( each)?|\d+\w+ level \(\d+ slots?\)):/gi.exec(lineText);
		const isSpellListLine = wrappedLevel != undefined || labelMatch != null;
		if(!isSpellListLine)
			return { model, segments: [], index: -1, isSpellListLine: false };
		const labelEnd = labelMatch ? labelMatch.index + labelMatch[0].length : 0;
		const segments = [];
		let cursor = 0;
		lineText.split(',').forEach((part, partIndex) => {
			const start = lineStart + cursor;
			const end = start + part.length;
			if(partIndex === 0 && labelEnd > 0){
				const trimLength = Math.min(labelEnd, part.length);
				segments.push({ text: part.slice(trimLength), start: start + trimLength, end });
			} else {
				segments.push({ text: part, start, end });
			}
			cursor += part.length + 1; // +1 accounts for the comma removed by split
		});
		let index = segments.length - 1;
		for(let i=0; i<segments.length; i++){
			if(caretOffset <= segments[i].end || i === segments.length - 1){
				index = i;
				break;
			}
		}
		return { model, segments, index, isSpellListLine: true };
	}
	// detects a `[random]` or `[random <rarity>]` bracket on the current line
	getDndSheetRandomBracketMatch(cell){
		const model = this.getDndSheetCellTextModel(cell);
		const { text, caretOffset } = model;
		const lineStart = text.lastIndexOf('\n', Math.max(caretOffset - 1, 0)) + 1;
		let lineEnd = text.indexOf('\n', caretOffset);
		if(lineEnd === -1)
			lineEnd = text.length;
		const lineText = text.slice(lineStart, lineEnd);
		const itemTypes = ["potion", "wondrous item", "wondrous", "weapon", "armor", "ring", "wand", "rod", "staff", "scroll", "other gear", "other"];
		const rarityOptions = ["common", "uncommon", "rare", "very rare", "legendary", "artifact"];
        const combinedOptions = [...rarityOptions, ...itemTypes];
		
		const randomRegex = new RegExp(`\\[random\\s?(${combinedOptions.join('|')})?\\s?(${combinedOptions.join('|')})?\\]`, 'gi');
		// const randomRegex = /\[random\s?(common|uncommon|rare|very rare|legendary|artifact)\s?\]/gi;
		let match;
		while((match = randomRegex.exec(lineText)) != null){
			const start = lineStart + match.index;
			const end = start + match[0].length;
			const rarityMatch = rarityOptions.includes(match[1]?.toLowerCase().trim()) ? match[1] : rarityOptions.includes(match[2]?.toLowerCase().trim()) ? match[2] : undefined;
			let itemTypeMatch = itemTypes.includes(match[1]?.toLowerCase().trim()) ? match[1] : itemTypes.includes(match[2]?.toLowerCase().trim()) ? match[2] : undefined;
			itemTypeMatch = itemTypeMatch?.toLowerCase().trim() == 'wondrous' ? 'wondrous item' : itemTypeMatch?.toLowerCase().trim() == 'other' ? 'other gear' : itemTypeMatch;
			if(caretOffset >= start && caretOffset <= end)
				return { model, start, end, rarity: rarityMatch, itemType: itemTypeMatch };
		}
		return undefined;
	}
	getDndSheetCellRangePoint(model, offset, cell){
		for(const run of model.runs){
			if(offset <= run.end)
				return { node: run.node, offset: Math.max(0, offset - run.start) };
		}
		const lastRun = model.runs[model.runs.length - 1];
		return lastRun ? { node: lastRun.node, offset: lastRun.node.nodeValue.length } : { node: cell, offset: cell.childNodes.length };
	}
	replaceDndSheetCellRange(cell, model, start, end, replacementText){
		const ownerDocument = cell.ownerDocument || document;
		const ownerWindow = ownerDocument.defaultView || window;
		const range = ownerDocument.createRange();
		const startPoint = this.getDndSheetCellRangePoint(model, start, cell);
		const endPoint = this.getDndSheetCellRangePoint(model, end, cell);
		range.setStart(startPoint.node, startPoint.offset);
		range.setEnd(endPoint.node, endPoint.offset);
		range.deleteContents();
		const textNode = ownerDocument.createTextNode(replacementText);
		range.insertNode(textNode);
		const caretRange = ownerDocument.createRange();
		caretRange.setStart(textNode, textNode.nodeValue.length);
		caretRange.collapse(true);
		const selection = ownerWindow.getSelection?.();
		if(selection){
			selection.removeAllRanges();
			selection.addRange(caretRange);
		}
	}
	// like replaceDndSheetCellRange but inserts an <a> instead of a plain text node
	replaceDndSheetCellRangeHtml(cell, model, start, end, html){
		const ownerDocument = cell.ownerDocument || document;
		const ownerWindow = ownerDocument.defaultView || window;
		const range = ownerDocument.createRange();
		const startPoint = this.getDndSheetCellRangePoint(model, start, cell);
		const endPoint = this.getDndSheetCellRangePoint(model, end, cell);
		range.setStart(startPoint.node, startPoint.offset);
		range.setEnd(endPoint.node, endPoint.offset);
		range.deleteContents();
		const fragment = range.createContextualFragment(html);
		const lastNode = fragment.lastChild;
		range.insertNode(fragment);
		const caretRange = ownerDocument.createRange();
		if(lastNode){
			caretRange.setStartAfter(lastNode);
		} else {
			caretRange.setStart(range.startContainer, range.startOffset);
		}
		caretRange.collapse(true);
		const selection = ownerWindow.getSelection?.();
		if(selection){
			selection.removeAllRanges();
			selection.addRange(caretRange);
		}
	}
	getDndSheetSuggestionAnchorRect(cell){
		const ownerDocument = cell.ownerDocument || document;
		const selection = (ownerDocument.defaultView || window).getSelection?.();
		if(selection && selection.rangeCount > 0 && cell.contains(selection.focusNode)){
			const range = selection.getRangeAt(0).cloneRange();
			range.collapse(true);
			let rect = range.getClientRects()[0];
			if(!rect || (!rect.width && !rect.height)){
				rect = range.getBoundingClientRect();
			}
			if(rect && (rect.width || rect.height || rect.top)){
				return rect;
			}
		}
		return cell.getBoundingClientRect();
	}
	/** Resolves which document a floating suggestion box should be appended to: the top window's document
	 * when the cell lives inside a same-page iframe (e.g. tinyMCE), or the cell's own document otherwise
	 * (e.g. a genuine popout window). */
	getSuggestionHostDocument(node){
		const ownerDocument = node?.nodeType === 9 ? node : (node?.ownerDocument || document);
		const ownerWindow = ownerDocument.defaultView || window;
		if(ownerWindow !== window && ownerWindow.frameElement && ownerWindow.frameElement.ownerDocument === document)
			return document;
		return ownerDocument;
	}
	// pixel offset to add to a cell's own-document rect to position it correctly within the suggestion host document
	getSuggestionFrameOffset(cell){
		const ownerDocument = cell?.ownerDocument || document;
		const ownerWindow = ownerDocument.defaultView || window;
		if(ownerWindow !== window && ownerWindow.frameElement && ownerWindow.frameElement.ownerDocument === document){
			const frameRect = ownerWindow.frameElement.getBoundingClientRect();
			return { left: frameRect.left, top: frameRect.top };
		}
		return { left: 0, top: 0 };
	}
	showDndSheetCellSuggestions(cell, suggestionType, onSelect, insertOptions = {}){
		const target = $(cell);
		const hostDocument = this.getSuggestionHostDocument(cell);
		const hostWindow = hostDocument.defaultView || window;
		const frameOffset = this.getSuggestionFrameOffset(cell);

		const randomMatch = this.getDndSheetRandomBracketMatch(cell);
		const segmentInfo = randomMatch ? undefined : this.getDndSheetSuggestionCommaSegment(cell);
		const useSegmentedMatch = segmentInfo?.isSpellListLine === true;
		// a spell list line always searches spells only, regardless of the cell's assigned suggestion type
		const effectiveSuggestionType = randomMatch ? 'random' : (useSegmentedMatch ? 'spellcasting' : suggestionType);
		const searchText = randomMatch ? '' : (useSegmentedMatch ? segmentInfo.segments[segmentInfo.index].text.trim() : target.text().trim());
		const suggestions = randomMatch
			? this.getRandomItemSuggestions(randomMatch.rarity, randomMatch.itemType)
			: this.getDndSheetCellSuggestionItems(effectiveSuggestionType, searchText);
		this.removeDndSheetCellSuggestions(hostDocument);
		if(suggestions.length === 0)
			return;
		const suggestionBox = $(`<div class="dnd-sheet-cell-suggestions" role="listbox"></div>`);
		suggestionBox.data('sourceElement', cell);
		suggestions.forEach((suggestion, index) => {
			const option = $(`<button type="button" class="dnd-sheet-cell-suggestion" data-index="${index}" role="option" aria-selected="false">
				<span class="dnd-sheet-cell-suggestion-name"></span>
				${suggestion.isLegacy ? `<span class="dnd-sheet-cell-suggestion-legacy">L</span>` : ''}
				<span class="dnd-sheet-cell-suggestion-type"></span>
				
			</button>`);
			const suggestionName = option.find('.dnd-sheet-cell-suggestion-name');
			suggestionName.text(suggestion.name);
			const tooltipTemplate = $(this.buildTooltipLinkHtml(suggestion));
			if(tooltipTemplate.length > 0){
				suggestionName
					.addClass(tooltipTemplate.attr('class'))
					.attr('href', tooltipTemplate.attr('href'));
			}
			option.find('.dnd-sheet-cell-suggestion-type').text(suggestion.type);
			option.on('mouseenter', () => {
				this.setActiveDndSheetCellSuggestion(hostDocument, index);
			});
			option.on('mousedown', (event) => {
				event.preventDefault();
				event.stopPropagation();
				if(randomMatch){
					this.replaceDndSheetCellRangeHtml(cell, randomMatch.model, randomMatch.start, randomMatch.end, this.buildTooltipLinkHtml(suggestion));	
				} else if(useSegmentedMatch){
					const segment = segmentInfo.segments[segmentInfo.index];
					this.replaceDndSheetCellRangeHtml(cell, segmentInfo.model, segment.start, segment.end, this.buildTooltipLinkHtml(suggestion));
				} else{
					target.html(this.buildTooltipLinkHtml(suggestion));
				} 
				this.populateDndSheetSuggestionDetails(cell, suggestion);
				this.removeDndSheetCellSuggestions(hostDocument);
				onSelect?.();
				cell.focus();
			});
			suggestionName[0].style.setProperty('--dnd-sheet-suggestion-color', suggestion.color);
			suggestionName[0].style.setProperty('color', 'var(--dnd-sheet-suggestion-color)');
			suggestionBox.append(option);
		});
		this.add_journal_tooltip_targets(suggestionBox);
		add_stat_block_hover(suggestionBox);
		$(hostDocument.body).append(suggestionBox);
		const rect = cell.getBoundingClientRect();
		const anchorRect = this.getDndSheetSuggestionAnchorRect(cell);
		suggestionBox.css({
			position: 'absolute',
			left: `${rect.left + frameOffset.left + hostWindow.scrollX}px`,
			top: '0px',
			width: `240px`,
			'z-index': 100000000,
			background: 'var(--background-color, #fff)',
			color: 'var(--text-color, #111)',
			border: '1px solid var(--border-color, #999)',
			'box-shadow': '0 2px 8px rgba(0, 0, 0, 0.25)',
			'border-radius': '4px',
			padding: '3px',
			visibility: 'hidden'
		});

		const suggestionBoxHeight = suggestionBox.outerHeight();
		suggestionBox.css({
			top: `${anchorRect.top + frameOffset.top + hostWindow.scrollY - suggestionBoxHeight}px`,
			visibility: 'visible'
		});
		this.setActiveDndSheetCellSuggestion(hostDocument, 0);
	}
	/** Determines whether the caret in a tinyMCE note editor is somewhere suggestions should appear:
	 * a party-loot-table item-link-cell, a spellcasting list line, or a [random...] bracket. */
	getTinyMceSuggestionCellFromEvent(e){
		const ownerDocument = e.target?.ownerDocument || document;
		const selection = (ownerDocument.defaultView || window).getSelection?.();
		let anchor = selection && selection.rangeCount > 0 ? selection.anchorNode : e.target;
		if(anchor && anchor.nodeType === Node.TEXT_NODE)
			anchor = anchor.parentElement;
		if(!anchor)
			return undefined;
		const lootCell = $(anchor).closest('.party-item-table td.item-link-cell')[0];
		if(lootCell)
			return { cell: lootCell, suggestionType: 'equipment', insertOptions:  {} };
		const block = $(anchor).closest('p, li, td, div, h1, h2, h3, h4, h5, h6')[0];
		if(!block)
			return undefined;
		if(this.getDndSheetRandomBracketMatch(block))
			return { cell: block, suggestionType: 'random', insertOptions: { wrapTag: 'magicItem' } };
		if(this.getDndSheetSuggestionCommaSegment(block).isSpellListLine)
			return { cell: block, suggestionType: 'spellcasting', insertOptions: {} };
		return undefined;
	}

	bindTinyMceSuggestionEvents(editor){
		const self = this;
		let suppressNextSuggestionFocusin = false;
		editor.on('keydown keyup input focusin', function(e){
			if(e.type == 'focusin' && suppressNextSuggestionFocusin){
				suppressNextSuggestionFocusin = false;
				return;
			}
			const context = self.getTinyMceSuggestionCellFromEvent(e);
			if(!context)
				return;
			const { cell, suggestionType, insertOptions } = context;
			const hostDocument = self.getSuggestionHostDocument(cell);
			if(e.type == 'keydown' && !['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(e.key))
				return;
			if(e.type == 'keyup' && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key))
				return;
			if(e.type == 'keydown' && e.key == 'Tab'){
				suppressNextSuggestionFocusin = true;
				self.removeDndSheetCellSuggestions(hostDocument);
				return;
			}
			if(e.type == 'keydown' && ['ArrowDown', 'ArrowUp'].includes(e.key)){
				e.preventDefault();
				if(self.getDndSheetCellSuggestionOptions(hostDocument).length === 0){
					self.showDndSheetCellSuggestions(cell, suggestionType, undefined, insertOptions);
				}
				self.moveActiveDndSheetCellSuggestion(hostDocument, e.key == 'ArrowDown' ? 1 : -1);
				return;
			}
			if(e.type == 'keyup' && !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key))
				return;
			if(e.key == 'Escape'){
				e.preventDefault();
				self.removeDndSheetCellSuggestions(hostDocument);
				return;
			}
			if(e.key == 'Enter'){
				const activeSuggestion = $('.dnd-sheet-cell-suggestions .dnd-sheet-cell-suggestion.is-active', hostDocument).first();
				const selectedSuggestion = activeSuggestion.length > 0 ? activeSuggestion : $('.dnd-sheet-cell-suggestions .dnd-sheet-cell-suggestion', hostDocument).first();
				if(selectedSuggestion.length > 0){
					e.preventDefault();
					selectedSuggestion.trigger('mousedown');
				}
				return;
			}
			self.showDndSheetCellSuggestions(cell, suggestionType, () => editor.fire('change'), insertOptions);
		});
		const dismissNamespace = `tinyMceSuggestionDismiss${editor.id}`;
		const dismissHandler = function(e){
			const hostDocument = self.getSuggestionHostDocument(editor.getDoc());
			const suggestionBox = $('.dnd-sheet-cell-suggestions', hostDocument);
			if(suggestionBox.length === 0)
				return;
			if($(e.target).closest('.dnd-sheet-cell-suggestions').length > 0)
				return;
			const sourceElement = suggestionBox.data('sourceElement');
			if(sourceElement && $(e.target).closest(sourceElement).length > 0)
				return;
			self.removeDndSheetCellSuggestions(hostDocument);
		};
		editor.on('init', function(){
			$(document).off(`pointerdown.${dismissNamespace} mousedown.${dismissNamespace}`).on(`pointerdown.${dismissNamespace} mousedown.${dismissNamespace}`, dismissHandler);
		});
		editor.on('remove', function(){
			$(document).off(`pointerdown.${dismissNamespace} mousedown.${dismissNamespace}`);
		});
	}
	/** Makes PC-template blocks editable, copyable, and draggable inside TinyMCE.*/
	bindTinyMceDndSheetBlockEvents(editor){
		let draggedBlock = null;
		const iconSvg = {
			drag: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor" aria-hidden="true"><circle cx="9" cy="5" r="1.5"/><circle cx="15" cy="5" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="19" r="1.5"/><circle cx="15" cy="19" r="1.5"/></svg>',
			copy: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor" aria-hidden="true"><path d="M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z"/></svg>',
			delete: '<svg viewBox="0 0 24 24" style="width:16px;height:16px;fill:currentColor" aria-hidden="true"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM8 9h8v10H8V9zm7.5-5-1-1h-5l-1 1H5v2h14V4z"/></svg>'
		};
		const controlStyle = 'display:none !important;position:absolute !important;top:3px;z-index:10;width:20px;height:20px;box-sizing:border-box;overflow:hidden;padding:1px;border:1px solid #ddd;border-radius:3px;background:#222;color:#fff;line-height:16px;';
		const setup = () => {
			const body = editor.getBody();
			if(!body) return;
			$(body).find('.dnd-sheet .section-title').attr('contenteditable', 'true').parent().addClass('avtt-dnd-sheet-block');
			$(body).find('.dnd-sheet .hp-box').addClass('avtt-dnd-sheet-block');
			$(body).find('.dnd-sheet .avtt-dnd-sheet-block').each(function(){
					const block = $(this);
					block.attr('data-avtt-block-positioned', 'true');
					block[0].style.setProperty('position', 'relative', 'important');
					if(block.children('.dnd-sheet-block-drag-handle').length === 0){
						block.append($(`<button type="button" class="dnd-sheet-block-drag-handle" contenteditable="false" data-mce-bogus="all" aria-label="Drag block" title="Drag block" style="${controlStyle}right:52px;cursor:grab;">${iconSvg.drag}</button>`));
					}
					if(block.children('.dnd-sheet-block-copy-button').length === 0){
						block.append($(`<button type="button" class="dnd-sheet-block-copy-button" contenteditable="false" data-mce-bogus="all" aria-label="Copy block" title="Copy block" style="${controlStyle}right:28px;">${iconSvg.copy}</button>`));
					}
					if(block.children('.dnd-sheet-block-delete-button').length === 0){
						block.append($(`<button type="button" class="dnd-sheet-block-delete-button" contenteditable="false" data-mce-bogus="all" aria-label="Delete block" title="Delete block" style="${controlStyle}right:4px;">${iconSvg.delete}</button>`));
					}
			});
		};
		editor.on('init SetContent NodeChange Undo Redo', setup);
		editor.on('mouseover mouseout', function(e){
			const block = $(e.target).closest('.avtt-dnd-sheet-block');
			if(block.length === 0 || (e.type === 'mouseout' && e.relatedTarget && block[0].contains(e.relatedTarget))) return;
			block.children('.dnd-sheet-block-drag-handle, .dnd-sheet-block-copy-button, .dnd-sheet-block-delete-button').each(function(){
				this.style.setProperty('display', e.type === 'mouseover' ? 'inline-flex' : 'none', 'important');
			});
		});
		editor.on('click', function(e){
			const button = $(e.target).closest('.dnd-sheet-block-copy-button, .dnd-sheet-block-delete-button');
			if(button.length === 0) return;
			e.preventDefault();
			if(button.hasClass('dnd-sheet-block-delete-button') && !window.confirm('Delete this block?')) return;
			editor.undoManager.transact(() => {
				const block = button.parent();
				if(button.hasClass('dnd-sheet-block-delete-button')){
					block.remove();
					return;
				}
				const copy = block.clone(false, false);
				copy.find('.dnd-sheet-block-copy-button').remove();
				copy.find('.dnd-sheet-block-delete-button').remove();
				copy.find('.dnd-sheet-block-drag-handle').remove();
				block.after(copy);
				setup();
			});
			editor.fire('change');
		});
		const moveDraggedBlock = (event) => {
			if(!draggedBlock) return false;
			const targetSheet = $(event.target).closest('.dnd-sheet');
			const sheet = targetSheet.length > 0 ? targetSheet : draggedBlock.closest('.dnd-sheet');
			const columns = sheet.find('.avtt-dnd-sheet-block').parent().get().filter((column) => {
				if(!column || typeof column.getBoundingClientRect !== 'function') return false;
				const bounds = column.getBoundingClientRect();
				return event.clientX >= bounds.left && event.clientX <= bounds.right && event.clientY >= bounds.top && event.clientY <= bounds.bottom;
			}).sort((a, b) => (a.offsetWidth * a.offsetHeight) - (b.offsetWidth * b.offsetHeight));
			const column = $(columns[0]);
			if(column.length === 0) return false;
			const sibling = column.children('.avtt-dnd-sheet-block').not(draggedBlock).filter(function(){
				const bounds = this.getBoundingClientRect();
				return event.clientY < bounds.top + bounds.height / 2;
			}).first();
			if(sibling.length > 0) sibling.before(draggedBlock);
			else column.append(draggedBlock);
			return true;
		};
		editor.on('init', function(){
			const body = editor.getBody();
			if(!body || body.dataset.avttBlockDragBound) return;
			body.dataset.avttBlockDragBound = 'true';
			const ownerDocument = body.ownerDocument;
			let activePointerId;
			ownerDocument.addEventListener('pointerdown', (event) => {
				const handle = event.target.closest('.dnd-sheet-block-drag-handle');
				const block = handle?.parentElement;
				if(!block?.classList.contains('avtt-dnd-sheet-block')) return;
				event.preventDefault();
				activePointerId = event.pointerId;
				draggedBlock = $(block).addClass('dnd-sheet-block-dragging');
				handle.setPointerCapture?.(activePointerId);
			});
			ownerDocument.addEventListener('pointermove', (event) => {
				if(!draggedBlock || event.pointerId !== activePointerId) return;
				event.preventDefault();
				moveDraggedBlock(event);
			});
			ownerDocument.addEventListener('pointerup', (event) => {
				if(!draggedBlock || event.pointerId !== activePointerId) return;
				draggedBlock.removeClass('dnd-sheet-block-dragging');
				draggedBlock = null;
				activePointerId = undefined;
				editor.fire('change');
			});
		});
	}
	/** Adds a "+" element under every table while editing in tinyMCE, for quickly appending a row.
	 * marked data-mce-bogus="all" so tinyMCE excludes it when saving*/
	bindTinyMceTableRowButtons(editor){
		const syncButtonWidth = (table, button) => {
			const width = table.getBoundingClientRect().width;
			if(width > 0)
				button.style.width = `${width}px`;
		};
		const observeTableResize = (table, button) => {
			const ownerWindow = table.ownerDocument.defaultView || window;
			if(typeof ownerWindow.ResizeObserver !== 'function')
				return;
			const observer = new ownerWindow.ResizeObserver(() => syncButtonWidth(table, button));
			observer.observe(table);
		};
		const syncAddRowButtons = () => {
			const body = $(editor.getBody());
			body.find('.avtt-tinymce-add-row').each(function(){
				if(!$(this).prev().is('table'))
					$(this).remove();
			});
			body.find('table').each(function(){
				const table = this;
				const $table = $(table);
				if(!$table.parent().is('.table-overflow-wrapper')){
					$table.wrap('<div class="table-overflow-wrapper"></div>');
				}
				let button = $table.next('.avtt-tinymce-add-row');
				if(button.length === 0){
					button = $(`<div class="avtt-tinymce-add-row" contenteditable="false" data-mce-bogus="all">+</div>`);
					$table.after(button);
				}
				syncButtonWidth(table, button[0]);
				if(!$table.data('avttRowButtonObserved')){
					observeTableResize(table, button[0]);
					$table.data('avttRowButtonObserved', true);
				}

			});
		};
		editor.on('init SetContent NodeChange Undo Redo', syncAddRowButtons);
		editor.on('mousedown', function(e){
			const button = $(e.target).closest('.avtt-tinymce-add-row');
			if(button.length === 0)
				return;
			e.preventDefault();
			const table = button.prev('table');
			if(table.length === 0)
				return;
			const tbody = table.find('tbody');
			const targetContainer = tbody.length > 0 ? tbody : table;
			const lastRow = targetContainer.find('> tr:last');
			if(lastRow.length === 0)
				return;
			const newRow = lastRow.clone();
			newRow.find('td, th').html('&nbsp;');
			targetContainer.append(newRow);
			syncButtonWidth(table[0], button[0]);
			editor.fire('change');
		});
	}

	async getSortableJquery(ownerDocument){
		const ownerWindow = ownerDocument.defaultView || window;
		if(ownerDocument === document){
			return $;
		}
		if(ownerWindow.jQuery && ownerWindow.jQuery !== window.jQuery && ownerWindow.jQuery.fn?.sortable){
			return ownerWindow.jQuery;
		}
		if(!ownerWindow.avttJqueryUiPromise){
			ownerWindow.avttJqueryUiPromise = (async () => {
				const scriptNames = ['jquery-3.6.0.min.js', 'jquery-ui.min.js', 'jquery.ui.touch-punch.js'];
				for(const scriptName of scriptNames){
					await this.loadScriptInDocument(ownerDocument, `${window.EXTENSION_PATH}${scriptName}`);
				}
			})();
		}
		await ownerWindow.avttJqueryUiPromise;
		return ownerWindow.jQuery;
	}
	loadScriptInDocument(ownerDocument, src){
		return new Promise((resolve, reject) => {
			const script = ownerDocument.createElement('script');
			script.src = src;
			script.onload = resolve;
			script.onerror = reject;
			ownerDocument.head.appendChild(script);
		});
	}
	/** Sums the Weight column of every equipment table and shows the running total in that column's header. */
	updateEquipmentWeightTotals(target){
		$(target).find('.equipment-field table').each(function(){
			const table = $(this);
			const headers = table.find('thead th').not('.header-spacer');
			let weightIndex = -1;
			headers.each(function(index){
				if(weightIndex === -1 && $(this).text().trim().toLowerCase().startsWith('weight'))
					weightIndex = index;
			});
			if(weightIndex === -1)
				return;
			let total = 0;
			table.find('tbody tr').each(function(){
				const weight = parseFloat($(this).children('td').not('.table-row-drag-handle').eq(weightIndex).text().replace(/[^0-9.\-]/g, ''));
				if(!isNaN(weight))
					total += weight;
			});
			const header = headers.eq(weightIndex);
			header.find('.avtt-equipment-weight-total').remove();
			header.append(`<span class="avtt-equipment-weight-total" contenteditable="false"> ${Math.round(total * 100) / 100} lb</span>`);
		});
	}
	setupDndSheetTableSortable(table, ownerDocument, persistCurrentNoteText, equipmentSortGroup){
		const initializeSortable = (sortableJquery) => {
			const $table = sortableJquery(table);
			const rowsContainer = $table.find('tbody').length > 0 ? $table.find('tbody') : $table;
			const isEquipmentTable = $table.closest('.equipment-field').length > 0;
			const rowCount = rowsContainer.find('> tr').length;
			if (!isEquipmentTable && rowCount <= 1) {
				return;
			}
			if(isEquipmentTable && equipmentSortGroup)
				$table.attr('data-avtt-equipment-sort-group', equipmentSortGroup);
			rowsContainer.find('> tr').each(function() {
				const $row = sortableJquery(this);
				if ($row.find('> .table-row-drag-handle').length === 0) {
					const $handleCell = sortableJquery('<td class="table-row-drag-handle" contenteditable="false" aria-hidden="true">⋮⋮</td>');
					$row.prepend($handleCell);
				}
				this.setAttribute('draggable', 'false');
				$row.off('dragstart.dndSheetRowSort dragover.dndSheetRowSort dragend.dndSheetRowSort drop.dndSheetRowSort');
				$row.find('> .table-row-drag-handle').off('pointerdown.dndSheetRowSort mousedown.dndSheetRowSort pointerup.dndSheetRowSort mouseup.dndSheetRowSort');
			});
			if ($table.data('ui-sortable')) {
				$table.sortable('destroy');
			}
			$table.sortable({
				items: '> tbody > tr, > tr',
				handle: '.table-row-drag-handle',
				connectWith: isEquipmentTable && equipmentSortGroup ? `table[data-avtt-equipment-sort-group="${equipmentSortGroup}"]` : false,
				placeholder: 'ui-sortable-placeholder',
				scroll: false,
				helper: function(e, ui) {
					ui.children().each(function() {
						$(this).width($(this).width());
					});
					return ui;
				},
				start: function(e, ui) {
					const $cells = ui.item.children('td, th');
					let placeholderHtml = '';

					$cells.each(function() {
						const width = $(this).outerWidth();
						placeholderHtml += '<td style="width:' + width + 'px; box-sizing: border-box;">&nbsp;</td>';
					});

					ui.placeholder.html(placeholderHtml);
					ui.placeholder.height(ui.item.height());
				},
				stop: function(e, ui) {
					const $cells = ui.item.children('td, th');
					$cells.css('width', '');
					$cells.each(function() {
						if (!$.trim($(this).attr('style'))) {
							$(this).removeAttr('style');
						}
					});
				},
				update: function() {
					persistCurrentNoteText({forceSave: false, rescanStatBlock: false});
				}
			});
		};
		if(ownerDocument === document){
			initializeSortable($);
			return;
		}
		this.getSortableJquery(ownerDocument).then(initializeSortable).catch((error) => {
			console.warn('Failed to initialize sortable in popout document', error);
		});
	}
	/** Adds copy controls and connected column sorting to PC-template blocks. */
	setupDndSheetBlockSorting(noteText, ownerDocument, persistCurrentNoteText, sortGroup){
		const ownerWindow = ownerDocument.defaultView || window;
		const initializeSortable = (sortableJquery) => {
			const columns = sortableJquery(noteText).find('.dnd-sheet .avtt-dnd-sheet-block').parent();
			columns.attr('data-avtt-block-sort-group', sortGroup);
			columns.each(function(){
				const column = sortableJquery(this);
				let scrollPopoutViewport = false;
				let viewportScrollStyle;
				let previousOverflowAnchor;
				let previousOverflowAnchorPriority;
				if(column.data('ui-sortable'))
					column.sortable('destroy');
				column.sortable({
					items: '> .avtt-dnd-sheet-block',
					handle: '.dnd-sheet-block-drag-handle',
					cancel: 'input, textarea, select, option, [contenteditable="true"]',
					connectWith: `[data-avtt-block-sort-group="${sortGroup}"]`,
					placeholder: 'dnd-sheet-block-placeholder',
					forcePlaceholderSize: true,
					tolerance: 'pointer',
					start: function(event, ui){
						const sortable = column.sortable('instance');
						const scrollParent = sortable.scrollParent[0];
						scrollPopoutViewport = ownerDocument !== document &&
							(scrollParent === ownerDocument || scrollParent === ownerDocument.documentElement ||
								(scrollParent === ownerDocument.body &&
									ownerWindow.getComputedStyle(ownerDocument.documentElement).overflow === 'visible'));
						column.sortable('option', 'scroll', !scrollPopoutViewport);
						if(scrollPopoutViewport){
							viewportScrollStyle = (ownerDocument.scrollingElement || ownerDocument.documentElement).style;
							previousOverflowAnchor = viewportScrollStyle.getPropertyValue('overflow-anchor');
							previousOverflowAnchorPriority = viewportScrollStyle.getPropertyPriority('overflow-anchor');
							// Moving the placeholder must not make the browser anchor-scroll the page.
							viewportScrollStyle.setProperty('overflow-anchor', 'none');
						}
						ui.placeholder.height(ui.item.outerHeight());
					},
					sort: function(event){
						if(!scrollPopoutViewport)
							return;
						// about:blank popouts can report content dimensions as jQuery's window size.
						const sensitivity = column.sortable('option', 'scrollSensitivity');
						const speed = column.sortable('option', 'scrollSpeed');
						const deltaY = event.clientY < sensitivity ? -speed :
							ownerWindow.innerHeight - event.clientY < sensitivity ? speed : 0;
						const deltaX = event.clientX < sensitivity ? -speed :
							ownerWindow.innerWidth - event.clientX < sensitivity ? speed : 0;
						const previousX = ownerWindow.scrollX;
						const previousY = ownerWindow.scrollY;
						if(deltaX || deltaY){
							ownerWindow.scrollBy(deltaX, deltaY);
							if(ownerWindow.scrollX !== previousX || ownerWindow.scrollY !== previousY)
								column.sortable('refreshPositions');
						}
					},
					stop: function(){
						if(viewportScrollStyle){
							viewportScrollStyle.setProperty('overflow-anchor', previousOverflowAnchor, previousOverflowAnchorPriority);
							viewportScrollStyle = undefined;
						}
						scrollPopoutViewport = false;
					},
					update: function(){
						persistCurrentNoteText({forceSave: true, rescanStatBlock: false});
					}
				});
			});
		};
		if(ownerDocument === document){
			initializeSortable($);
			return;
		}
		this.getSortableJquery(ownerDocument).then(initializeSortable).catch((error) => {
			console.warn('Failed to initialize PC-template block sorting in popout document', error);
		});
	}
	bindDndSheetTemplateEvents(id, note_text, note_container, options = {}){
		const self = this;
		const container = $(note_container);
		const initialNoteText = $(note_text);
		if(container.find('.dnd-sheet').length === 0 && initialNoteText.find('.dnd-sheet').length === 0){
			return;
		}
		const ownerDocument = container[0]?.ownerDocument || initialNoteText[0]?.ownerDocument || document;
		const ownerWindow = ownerDocument.defaultView || window;
		if(ownerDocument !== document && typeof pcTemplateTabKey === 'function'){
			$(ownerDocument).off('keydown.pcTemplateTabKey').on('keydown.pcTemplateTabKey', pcTemplateTabKey);
		}
		const tokenId = options.tokenId;
		const downloadToken = options.downloadToken ?? (ownerDocument !== document ? (window.TOKEN_OBJECTS[tokenId] || window.all_token_objects?.[tokenId]) : undefined);
		const uploadId = options.uploadId ?? (tokenId ?? id);
		const getCurrentNoteText = () => self.getDisplayedNoteText(container, initialNoteText);
		const persistCurrentNoteText = (persistOptions) => {
			self.persistStatBlockContent(id, getCurrentNoteText(), container, {tokenId, ...persistOptions});
		};
		let suppressNextSuggestionFocusin = false;
		const setLockState = () => {
			const currentNoteText = getCurrentNoteText();
			currentNoteText.find('.dnd-sheet').toggleClass('avtt-dnd-sheet-controls-unlocked', !!window.unlockTemplateStatBlocks);
			if(!window.unlockTemplateStatBlocks){
				currentNoteText.find('.dnd-sheet button').attr("contenteditable", "false");
				currentNoteText.find('.dnd-sheet-block-drag-handle, .dnd-sheet-block-copy-button, .dnd-sheet-block-delete-button').each(function(){
					this.style.setProperty('display', 'none', 'important');
				});
			} else{
				currentNoteText.find('.dnd-sheet [contenteditable]:not(.table-row-drag-handle):not(.add-table-row):not(.dnd-sheet-block-copy-button):not(.dnd-sheet-block-delete-button):not(.dnd-sheet-block-drag-handle):not(.injected-input):not(.added-input-desc)').attr("contenteditable", "true");
			}
		};

		getCurrentNoteText().find('a').attr('contenteditable', 'false');
		const sortGroup = `dnd-sheet-block-sort-${id}`;
		const equipmentSortGroup = `dnd-sheet-equipment-sort-${id}`;
		const setupEquipmentTableSorting = () => {
			getCurrentNoteText().find('.dnd-sheet .equipment-field table').each(function() {
				self.setupDndSheetTableSortable(this, ownerDocument, persistCurrentNoteText, equipmentSortGroup);
			});
		};
		const setupBlockControls = () => {
			const currentNoteText = getCurrentNoteText();
			currentNoteText.find('.dnd-sheet .section-title').attr('contenteditable', 'true');
			currentNoteText.find('.dnd-sheet .section-title').parent().addClass('avtt-dnd-sheet-block');
			currentNoteText.find('.dnd-sheet .hp-box').addClass('avtt-dnd-sheet-block');
			currentNoteText.find('.dnd-sheet .avtt-dnd-sheet-block').each(function(){
				const block = $(this);
				block.attr('data-avtt-block-positioned', 'true');
				block[0].style.setProperty('position', 'relative', 'important');
				const controlStyle = 'display:none !important;position:absolute !important;top:3px;z-index:10;width:20px;height:20px;box-sizing:border-box;overflow:hidden;padding:1px;border:1px solid #ddd;border-radius:3px;background:#222;color:#fff;line-height:16px;';
				if(block.children('.dnd-sheet-block-drag-handle').length === 0){
					block.append($(`<button type="button" class="dnd-sheet-block-drag-handle" contenteditable="false" aria-label="Drag block" title="Drag block" style="${controlStyle}right:52px;cursor:grab;"><span class="material-symbols-outlined">drag_indicator</span></button>`));
				}
				if(block.children('.dnd-sheet-block-copy-button').length === 0){
					block.append($(`<button type="button" class="dnd-sheet-block-copy-button" contenteditable="false" aria-label="Copy block" title="Copy block" style="${controlStyle}right:28px;"><span class="material-symbols-outlined">content_copy</span></button>`));
				}
				if(block.children('.dnd-sheet-block-delete-button').length === 0){
					block.append($(`<button type="button" class="dnd-sheet-block-delete-button" contenteditable="false" aria-label="Delete block" title="Delete block" style="${controlStyle}right:4px;"><span class="material-symbols-outlined">delete</span></button>`));
				}
			});
			self.setupDndSheetBlockSorting(currentNoteText, ownerDocument, persistCurrentNoteText, sortGroup);
		};
		setupBlockControls();
		container.off('mouseenter.dndSheetBlockControls mouseleave.dndSheetBlockControls').on('mouseenter.dndSheetBlockControls mouseleave.dndSheetBlockControls', '.dnd-sheet .avtt-dnd-sheet-block', function(e){
			if(!window.unlockTemplateStatBlocks) return;
			$(this).children('.dnd-sheet-block-drag-handle, .dnd-sheet-block-copy-button, .dnd-sheet-block-delete-button').each(function(){
				this.style.setProperty('display', e.type === 'mouseenter' ? 'inline-flex' : 'none', 'important');
			});
		});
		container.off('pointerdown.dndSheetBlockCopy, touchstart.dndSheetBlockCopy').on('pointerdown.dndSheetBlockCopy, touchstart.dndSheetBlockCopy', '.dnd-sheet-block-copy-button', (e) => {
			e.preventDefault();
			e.stopImmediatePropagation();
			const block = $(e.currentTarget).parent();
			const copy = block.clone(false, false);
			copy.find('.dnd-sheet-block-copy-button').remove();
			copy.find('.dnd-sheet-block-delete-button').remove();
			block.after(copy);
			setupBlockControls();
			setupEquipmentTableSorting();
			self.updateEquipmentWeightTotals(getCurrentNoteText());
			persistCurrentNoteText({forceSave: true, rescanStatBlock: false});
		});
		container.off('pointerdown.dndSheetBlockDelete, touchstart.dndSheetBlockDelete').on('pointerdown.dndSheetBlockDelete, touchstart.dndSheetBlockDelete', '.dnd-sheet-block-delete-button', (e) => {
			e.preventDefault();
			e.stopImmediatePropagation();
			if(!ownerWindow.confirm('Delete this block?')) return;
			$(e.currentTarget).parent().remove();
			persistCurrentNoteText({forceSave: true, rescanStatBlock: false});
		});
		container.off('focusout.editable').on('focusout.editable', '.dnd-sheet [contenteditable="true"]', (e)=>{
			e.preventDefault();
			e.stopPropagation();
			e.stopImmediatePropagation();
			const ownerDocument = e.target?.ownerDocument || document;
			setTimeout(() => {
				$('.dnd-sheet-cell-suggestions', ownerDocument).each(function(){
					const sourceElement = $(this).data('sourceElement');
					if(!sourceElement?.matches(':focus-within')){
						$(this).remove();
					}
				});
			}, 0);
			setTimeout(()=>{
				if(container.find('.dnd-sheet [contenteditable="true"]:is(:focus, :focus-within)').length>0) return;
				if($(e.target).is('.injected-input')) return;  
				persistCurrentNoteText({forceSave: false, rescanStatBlock: true});
			}, 10);
		});
		container.off('pointerdown.nonEditable, touchstart.nonEditable').on('pointerdown.nonEditable, touchstart.nonEditable', '.dnd-sheet :not([contenteditable=true])', (e)=>{
			if($(e.target).closest('.dnd-sheet-block-drag-handle, .dnd-sheet-block-copy-button, .dnd-sheet-block-delete-button').length > 0) return;
			if($(e.target).closest('[contenteditable=true]').length > 0) return;
			e.preventDefault();
			e.stopPropagation();
			container.find(':focus').blur();
		});
		container.off('change.checkbox').on('change.checkbox', '.dnd-sheet input', (e)=>{
			if (e.target && e.target.nodeName === 'INPUT' && e.target.type === 'checkbox') {				
				e.preventDefault();
				e.stopPropagation();
				e.stopImmediatePropagation();
				if (e.target.checked) {
					e.target.setAttribute('checked', 'checked');
				} else {
					e.target.removeAttribute('checked');
				}
			} else if (e.target && e.target.nodeName === 'INPUT' && e.target.type === 'number') {
				e.target.style.width = `${e.target.value.length+4}ch`;
			}
			persistCurrentNoteText({forceSave: true, rescanStatBlock: false});
		})
		container.off('pointerdown.profChange, touchstart.profChange').on('pointerdown.profChange, touchstart.profChange', '.dnd-sheet .prof-checkbox', (e)=>{
			e.preventDefault();
			e.stopPropagation();
			e.stopImmediatePropagation();
			const target = $(e.currentTarget);
			const currentState = parseInt(target.attr('data-state'));
			const newState = (currentState + 1) % 4;
			target.attr('data-state', newState);
			persistCurrentNoteText({forceSave: true, rescanStatBlock: false});
		})
		container.off('paste.dndSheet').on('paste.dndSheet', '.dnd-sheet [contentEditable="true"]', function (e) {
			e.preventDefault();
			e.stopPropagation();
			e.stopImmediatePropagation();
			const text = (e.originalEvent?.clipboardData || e.clipboardData || window.clipboardData).getData('text/plain');
			const ownerDocument = e.target?.ownerDocument || document;
			ownerDocument.execCommand('insertText', false, text);
		});
		container.off('keydown.dndSheetEnter').on('keydown.dndSheetEnter', '.dnd-sheet [contenteditable="true"]', function (e) {
			if(e.key !== 'Enter' || e.isDefaultPrevented()) return;
			const ownerDocument = e.target?.ownerDocument || document;
			if(self.getDndSheetCellSuggestionOptions(ownerDocument).length > 0) return;
			const selection = (ownerDocument.defaultView || window).getSelection();
			if(!selection || selection.rangeCount === 0 || !$(selection.anchorNode).closest('.dnd-sheet [contenteditable="true"]').length) return;
			// left to the browser this wraps the rest of the field in new divs, which rewrites the sheet's structure
			e.preventDefault();
			e.stopPropagation();
			const range = selection.getRangeAt(0);
			range.deleteContents();
			const lineBreak = ownerDocument.createElement('br');
			const caretAnchor = ownerDocument.createTextNode('\u200B');
			range.insertNode(lineBreak);
			lineBreak.parentNode.insertBefore(caretAnchor, lineBreak.nextSibling);
			range.setStart(caretAnchor, caretAnchor.nodeValue.length);
			range.collapse(true);
			selection.removeAllRanges();
			selection.addRange(range);
		});
		container.off('input.dndSheetSuggestion keydown.dndSheetSuggestion keyup.dndSheetSuggestion focusin.dndSheetSuggestion').on('input.dndSheetSuggestion keydown.dndSheetSuggestion keyup.dndSheetSuggestion focusin.dndSheetSuggestion', '.dnd-sheet', function(e){
			if(e.type == 'focusin' && suppressNextSuggestionFocusin){
				suppressNextSuggestionFocusin = false;
				return;
			}
			const suggestionCell = self.getDndSheetSuggestionCellFromEvent(e);
			if(!suggestionCell)
				return;
			if(e.type == 'keydown' && !['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Tab'].includes(e.key))
				return;
			if(e.type == 'keyup' && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key))
				return;
			if(e.type == 'keydown' && e.key == 'Tab'){
				suppressNextSuggestionFocusin = true;
				self.removeDndSheetCellSuggestions(suggestionCell.ownerDocument);
				return;
			}
			if(e.type == 'keydown' && ['ArrowDown', 'ArrowUp'].includes(e.key)){
				e.preventDefault();
				e.stopPropagation();
				e.stopImmediatePropagation();
				const cellSuggestionType = $(suggestionCell).attr('data-avtt-suggestion-type') || 'spellcasting';
				if(self.getDndSheetCellSuggestionOptions(suggestionCell.ownerDocument).length === 0){
					self.showDndSheetCellSuggestions(suggestionCell, cellSuggestionType);
				}
				self.moveActiveDndSheetCellSuggestion(suggestionCell.ownerDocument, e.key == 'ArrowDown' ? 1 : -1);
				return;
			}
			if(e.type == 'keyup' && !['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key))
				return;
			if(e.key == 'Escape'){
				e.preventDefault();
				self.removeDndSheetCellSuggestions(suggestionCell.ownerDocument);
				return;
			}
			if(e.key == 'Enter'){
				const ownerDocument = suggestionCell.ownerDocument || document;
				const activeSuggestion = $('.dnd-sheet-cell-suggestions .dnd-sheet-cell-suggestion.is-active', ownerDocument).first();
				const selectedSuggestion = activeSuggestion.length > 0 ? activeSuggestion : $('.dnd-sheet-cell-suggestions .dnd-sheet-cell-suggestion', ownerDocument).first();
				if(selectedSuggestion.length > 0){
					e.preventDefault();
					e.stopPropagation();
					e.stopImmediatePropagation();
					selectedSuggestion.trigger('mousedown');
				}
				return;
			}
			self.showDndSheetCellSuggestions(suggestionCell, $(suggestionCell).attr('data-avtt-suggestion-type') || 'spellcasting');
		});
		$(ownerDocument).off('pointerdown.dndSheetSuggestionDismiss mousedown.dndSheetSuggestionDismiss focusin.dndSheetSuggestionDismiss').on('pointerdown.dndSheetSuggestionDismiss mousedown.dndSheetSuggestionDismiss focusin.dndSheetSuggestionDismiss', function(e){
			if($('.dnd-sheet-cell-suggestions', ownerDocument).length === 0)
				return;
			if($(e.target).closest('.dnd-sheet-cell-suggestions').length > 0)
				return;
			const activeSuggestionCell = container.find('.dnd-sheet [data-avtt-suggestion-type][contenteditable="true"]:is(:focus, :focus-within)').first()[0];
			const targetSuggestionCell = $(e.target).closest('.dnd-sheet [data-avtt-suggestion-type][contenteditable="true"]').first()[0];
			if(activeSuggestionCell && targetSuggestionCell === activeSuggestionCell)
				return;
			self.removeDndSheetCellSuggestions(ownerDocument);
		});

		getCurrentNoteText().find('.dnd-sheet table').each(function() {
			self.setupDndSheetTableSortable(this, ownerDocument, persistCurrentNoteText, equipmentSortGroup);
			const $table = $(this);
			const header = $table.find('th').first().parent().parent();
			header.find('> tr').each(function() {
				const $row = $(this);
				if ($row.find('> .header-spacer').length === 0) {
					const $handleCell = $('<th class="header-spacer" aria-hidden="true"></th>');
					$row.prepend($handleCell);
				}
			});
		
			if($table.next('.add-table-row').length>0)
				return;
			const add_table_row = $(`<button class="add-table-row" contenteditable="false">+</button>`);
			$table.after(add_table_row);
		});
		container.off('pointerdown.addRow, touchstart.addRow').on('pointerdown.addRow, touchstart.addRow', '.dnd-sheet .add-table-row', function (e) {
			e.preventDefault();
			e.stopPropagation();
			e.stopImmediatePropagation();
			const table = $(e.target).prev('table');
			const tableBody = $(table).find('tbody');
			const targetContainer = tableBody.length>0 ? tableBody : table;
			const newRow = targetContainer.find('>tr:last').clone();
			newRow.find('td:not(.table-row-drag-handle), th').html('');
			targetContainer.append(newRow);
			persistCurrentNoteText({forceSave: false, rescanStatBlock: false});
		});
		setLockState();
		self.updateEquipmentWeightTotals(getCurrentNoteText());
		container.off('input.equipmentWeightTotal').on('input.equipmentWeightTotal', '.dnd-sheet .equipment-field', function(){
			self.updateEquipmentWeightTotals(getCurrentNoteText());
		});

		const popoutControls = ownerDocument !== document;
		if(options.showControls !== true && !popoutControls)
			return;
		const titleBar = container.find('.title_bar').first();
		let controlContainer = options.controlContainer ? $(options.controlContainer) : (titleBar.length > 0 ? titleBar : container);
		if(popoutControls){
			const currentNoteText = getCurrentNoteText();
			let toolbar = currentNoteText.children('.avtt-statblock-buffs').first();
			if(toolbar.length === 0){
				toolbar = $('<div class="avtt-statblock-buffs"></div>');
				currentNoteText.prepend(toolbar);
			}
			toolbar.addClass('avtt-popout-stat-toolbar');
			toolbar.find('.avtt-popout-stat-controls').remove();
			controlContainer = $('<div class="avtt-popout-stat-controls" contenteditable="false"></div>');
			toolbar.append(controlContainer);
		}
		controlContainer.find('.lockStatButton, .download_button, .upload_button').remove();
		const absoluteControls = titleBar.length === 0 && !popoutControls;
		const controlStyle = absoluteControls ? "cursor: pointer; position: absolute; top: 3px; width: 20px; height: 20px; color: #ddd;" : "cursor: pointer; position: relative; display:inline-block; color: #ddd;";
		const spanStyle = absoluteControls ? "font-size:20px;" : "font-size: 20px; position: relative; top: 4px;";
		const lockStatButton = $(`<div class='lockStatButton' style="${controlStyle}${absoluteControls ? 'left: 2px;' : ''}">
											<span title="Lock roll buttons so the text cursor isn't placed inside them on click" class="material-symbols-outlined" style="${spanStyle}">
											${window.unlockTemplateStatBlocks ? "lock_open_right" : "lock"}
											</span>
										</div>`)
		lockStatButton.off('click.lockStatBlock').on('click.lockStatBlock', ()=>{
			window.unlockTemplateStatBlocks = !window.unlockTemplateStatBlocks;
			const span = lockStatButton.find('>span');
			setLockState();
			span.text(window.unlockTemplateStatBlocks ? 'lock_open_right' : 'lock');
		})
		const downloadStat = $(`<div class='download_button' style="${controlStyle}${absoluteControls ? 'left: 25px;' : ''}">
											<span title="Download Statblock as HTML" class="material-symbols-outlined" style="${absoluteControls ? 'font-size:20px;' : 'font-size: 24px; position: relative; top: 4px;'}">
											download
											</span>
										</div>`)
		downloadStat.off('click.exportStatBlock').on('click.exportStatBlock', function () { 
			self.downloadStatBlock(id, downloadToken);
		});
		const uploadStat = $(`<div class='upload_button' style="${controlStyle}${absoluteControls ? 'left: 45px;' : ''}">
			<span title="Upload HTML Statblock" class="material-symbols-outlined" style="${absoluteControls ? 'font-size:20px;' : 'font-size: 24px; position: relative; top: 4px;'}">
				upload
			</span>
			<input accept='.html' class='import_pc_template' data-id='${uploadId}' type='file' single style='display: none' />
			</div>
		`);
		uploadStat.find('>span').off('click.importStatBlock').on('click.importStatBlock', function(){
			uploadStat.find('input[type="file"]').trigger('click');
		});
		uploadStat.find('input[type="file"]').change(function(e) {
			import_pc_template_html(e.target.files, getCurrentNoteText(), id, tokenId);
		});
		if(titleBar.length > 0 && !popoutControls){
			container.find('.title_bar_text').css('display', 'inline-block');
			titleBar.prepend(lockStatButton, downloadStat, uploadStat);
			titleBar.css({
				'display': 'flex',
				'align-items': 'center'
			});
		} else{
			controlContainer.prepend(lockStatButton, downloadStat, uploadStat);
		}
	}
	bindNotePopoutButton(id, note_container, statBlock = false){
		const self = this;
		note_container.find('.popout-button').off('click.popout').on('click.popout', function(event){
			const windowName = self.getNotePopoutName(id);
			popoutWindow(windowName, note_container.find(`div.note[data-id='${id}']`), note_container.width(), note_container.height());
			self.store_popout_note(windowName, id);
			const popoutBody = $(childWindows[windowName].document).find('body');
			const popoutNote = popoutBody.find(`div.note[data-id='${id}']`);
			const popoutNoteText = popoutNote.find('.note-text').first();
			self.bindDisplayedNoteEvents(id, popoutNote, popoutNoteText, popoutBody);
			self.injectDisplayedNoteRollControls(id, popoutNoteText, popoutBody);
			popoutBody.css('overflow', 'auto');
			$(event.currentTarget).closest('.resize_drag_window').hide();

		})
	}
	store_popout_note(windowName, noteId){
		if(!windowName || !noteId)
			return;
		const currentPopouts = JSON.parse(localStorage.getItem('avtt_popout_notes')) || {};
		currentPopouts[windowName] = noteId;
		localStorage.setItem('avtt_popout_notes', JSON.stringify(currentPopouts));
	}
	restore_popout_notes(){
		const currentPopouts = JSON.parse(localStorage.getItem('avtt_popout_notes')) || {};
		for(const windowName in currentPopouts){
			const noteId = currentPopouts[windowName];
			if(!this.notes[noteId]){
				this.clear_popout_note(windowName);
				continue;
			}
			const popoutWindow = window.open('', windowName);
			if(!popoutWindow || popoutWindow.closed){
				this.clear_popout_note(windowName);
				continue;
			}
			const popoutNote = $(popoutWindow.document).find(`div.note[data-id='${noteId}']`);
			if(popoutWindow.document.title !== windowName && popoutNote.length === 0){
				popoutWindow.close();
				this.clear_popout_note(windowName);
				continue;
			}
			window.childWindows[windowName] = popoutWindow;
			popoutWindow.onbeforeunload = function(){
				closePopout(windowName);
			};
			this.updateNotePopout(noteId);
		}
	}
	clear_popout_note(windowName){
		const currentPopouts = JSON.parse(localStorage.getItem('avtt_popout_notes')) || {};
		delete currentPopouts[windowName];
		localStorage.setItem('avtt_popout_notes', JSON.stringify(currentPopouts));
	}
	findNotePopoutWindow(id){
		for(const name in childWindows){
			const childWindow = childWindows[name];
			if(!childWindow || childWindow.closed)
				continue;
			try{
				if($(childWindow.document).find(`div.note[data-id='${id}']`).length > 0)
					return {name, childWindow};
			}
			catch(error){
				console.warn('Unable to check note popout window', name, error);
			}
		}
		return undefined;
	}
	findStatBlockPopoutWindow(id){
		for(const name in childWindows){
			const childWindow = childWindows[name];
			if(!childWindow || childWindow.closed)
				continue;
			try{
				if($(childWindow.document).find(`.custom-stat-block[data-stat-id="${id}"]`).length > 0)
					return {name, childWindow};
			}
			catch(error){
				console.warn('Unable to check stat block popout window', name, error);
			}
		}
		return undefined;
	}
	async renderDisplayedNote(id, note, note_text, note_container, scrollTop = 0){
		const self = this;
		note_text.empty();
		note_text.append(self.notes[id].text);
		$(note_text).find('.injected-input, .added-input-desc').remove();
		$(note_text).find('.add-input:not(.avtt-custom-tracker)').replaceWith((i, innerHtml) => {
			return innerHtml;
		});
		await this.translateHtmlAndBlocks(note_text, id);
		add_journal_roll_buttons(note_text);
		this.add_journal_tooltip_targets(note_text);
		this.block_send_to_buttons(note_text);
		add_stat_block_hover(note_text);
		add_aoe_statblock_click(note_text);
		$(note_text).find('.add-input').each(function(){window.JOURNAL.addTrackedInputs($(this), {noteId: id})})

		if(note.find('.note-text').length === 0){
			note.append(note_text);
		}
		note.find("a").attr("target", "_blank");
		if($(note).parent().length === 0){
			note_container.append(note);
		}
		self.bindDisplayedNoteEvents(id, note, note_text, note_container);
		this.positionNotePins(id, note_text);
		note_text[0].scrollTop = scrollTop;
		if(note_text.find('.dnd-sheet').length>0){
			self.bindDndSheetTemplateEvents(id, note_text, note_container, {showControls: $(note_container).find('.title_bar').length > 0});
			self.injectDisplayedNoteRollControls(id, note_text, note_container);
		}
	}
	async updateNotePopout(id, scrollTop = 0){
		const popout = this.findNotePopoutWindow(id);
		if(!popout)
			return false;
		const popoutBody = $(popout.childWindow.document).find('body');
		let popoutNote = popoutBody.find(`div.note[data-id='${id}']`);
		if(popoutNote.length === 0){
			popoutNote = $(`<div class='note' data-id='${id}'></div>`);
			popoutBody.append(popoutNote);
		}
		let popoutNoteText = popoutNote.find('.note-text').first();
		if(popoutNoteText.length === 0){
			popoutNoteText = $(`<div class='note-text'/>`);
		}
		await this.renderDisplayedNote(id, popoutNote, popoutNoteText, popoutBody, scrollTop);
		return true;
	}
	async updateStatBlockPopout(id, tokenId, scrollTop = 0){
		const popout = this.findStatBlockPopoutWindow(id);
		if(!popout || this.notes[id] == undefined)
			return false;
		const popoutBody = $(popout.childWindow.document).find('body');
		let targetRescan = popoutBody.find('.avtt-stat-block-container, .note-text').first();
		if(targetRescan.length === 0)
			return false;
		const token = window.TOKEN_OBJECTS[tokenId] || window.all_token_objects[tokenId];
		targetRescan.html(this.notes[id].text);
		popoutBody.find('.injected-input, .added-input-desc').remove();
		popoutBody.find('.add-input:not(.avtt-custom-tracker)').replaceWith((i, innerHtml) => {
			return innerHtml;
		})
		await this.translateHtmlAndBlocks(targetRescan);
		add_journal_roll_buttons(targetRescan, tokenId);
		this.add_journal_tooltip_targets(targetRescan);
		add_ability_tracker_inputs(targetRescan, tokenId);
		popoutBody.find('.add-input').each(function(){window.JOURNAL.addTrackedInputs($(this), {token, noteId: id})});
		add_stat_block_hover(targetRescan, tokenId);
		add_aoe_statblock_click(targetRescan, tokenId);
		targetRescan.find('a').attr('contenteditable', 'false');
		if(token){
			sync_pc_template(token, popoutBody);
			let imageUrl = parse_img(token.options.imgsrc);
			if(token.options.imgsrc.startsWith('above-bucket-not-a-url')){
				imageUrl = await getAvttStorageUrl(imageUrl);
			}
			targetRescan.append(`<div class="image" style="display: inline-block; position: relative;"><${(token.options.videoToken == true || ['.mp4', '.webm', '.m4v'].some(d => token.options.imgsrc.includes(d))) ? 'video disableremoteplayback muted' : 'img'}
				src="${imageUrl}"    
				class="monster-image"
				style="max-width: 100%;">
				</div>`);
			popoutBody.find("img.monster-image, .monster-image").each((i,block) => {
				createSendPlayerButton(block, "login", true).insertAfter(block);
			});
		}
		this.bindDndSheetTemplateEvents(id, targetRescan, popoutBody, {tokenId, showControls: false});
		if(typeof inject_statblock_buff_dropdown === 'function')
			inject_statblock_buff_dropdown(popoutBody, tokenId);
		targetRescan[0].scrollTop = scrollTop;
		return true;
	}

	/**
	 * Wraps elements that prevent the caret from being placed beside them.
	 * This is achieved by inserting zero-width space characters before and after such elements.
	 * It also adds zero-width space characters to the start and end of contenteditable elements, table cells, and table headers 
	 * To ensure the caret can be placed at the beginning or end of these elements.
	 * @param {HTMLElement} container - The container element within which to ensure enclosing/wrapping zero-width space characters.
	 */
	ensureEnclosingZWSP(container) {
		const zwspChar = '\u200B';
		const stripRegex = /[\u200B-\u200D\uFEFF]|&(ZeroWidthSpace|#8203|#x200B);/gi;
		const caretBoundaryTags = ['BR', 'DIV', 'P', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TABLE'];
		const docWalker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null);
		let textNode = docWalker.nextNode();
		while (textNode) {
			if (stripRegex.test(textNode.nodeValue)) {
				textNode.nodeValue = textNode.nodeValue.replace(stripRegex, '');
			}
			textNode = docWalker.nextNode();
		}
		container.normalize();


		const wrapTargets = container.querySelectorAll('.prof-checkbox, input[type="checkbox"], input[type="number"]');

		wrapTargets.forEach((target) => {
			if (target.previousSibling?.nodeType !== Node.TEXT_NODE) {
				target.parentNode.insertBefore(document.createTextNode(zwspChar), target);
			}

			if (target.nextSibling?.nodeType !== Node.TEXT_NODE) {
				target.parentNode.insertBefore(document.createTextNode(zwspChar), target.nextSibling);
			}
		});

		const targetContainers = container.querySelectorAll('[contenteditable="true"]');

		targetContainers.forEach((el) => {
			if(el.tagName === 'TABLE') return;
			if (el.firstChild?.nodeType === Node.TEXT_NODE) {
				el.firstChild.nodeValue = el.firstChild.nodeValue.trimStart();
			}
			if (el.lastChild?.nodeType === Node.TEXT_NODE) {
				el.lastChild.nodeValue = el.lastChild.nodeValue.trimEnd();
			}
			el.normalize();

			if (el.firstChild?.nodeType !== Node.TEXT_NODE  && !caretBoundaryTags.includes(el.firstChild?.tagName)) {
				el.insertBefore(document.createTextNode(zwspChar), el.firstChild);
			}
			if (el.lastChild?.nodeType !== Node.TEXT_NODE && !el.lastChild?.classList?.contains('add-table-row') && !caretBoundaryTags.includes(el.lastChild?.tagName)) {
				el.appendChild(document.createTextNode(zwspChar));
			}
		});
	}

	add_input_event_listeners(container, noteId, tokenId){
		// the roll buff bar lives inside the stat block, we don't want to count those
		const sheetCheckboxes = 'input[type="checkbox"]:not(.avtt-statblock-buffs input)';
		if(tokenId && window.all_token_objects[tokenId].options.customCheckboxes?.length > 0){
			container.find(sheetCheckboxes).each((i, el) => {
				el.checked = window.all_token_objects[tokenId].options.customCheckboxes.includes(i);
			});
		}
		
		container.off('change.checkbox').on('change.checkbox', 'input', (e)=>{
			const target = e.target;
			if (target && target.nodeName === 'INPUT' && target.type === 'checkbox') {				
				e.preventDefault();
				e.stopPropagation();
				e.stopImmediatePropagation();
				if (target.checked) {
					target.setAttribute('checked', 'checked');
				} else {
					target.removeAttribute('checked');
				}
				let note_text = $(target).closest(`:is(div.note, .note-flyout)[data-id]`)?.find('.note-text')?.first();
				if(note_text.length>0){
					const noteContent = basic_sanitize_html(note_text.html());
					window.JOURNAL.notes[noteId].text = noteContent;
					window.JOURNAL.setPersistTimeout();
					debounceSendNote(noteId, window.JOURNAL.notes[noteId], tokenId);
					if(noteId == tokenId && window.TOKEN_OBJECTS[tokenId]){
						window.TOKEN_OBJECTS[tokenId].place();
					}
				} else {
					note_text = $(target).closest(`.avtt-stat-block-container`);
					const mapAllCheckedInputIndexes = note_text.find(sheetCheckboxes).map((i, el) => el.checked ? i : -1).get().filter(i => i !== -1);
				
					window.all_token_objects[tokenId].options.customCheckboxes = mapAllCheckedInputIndexes;
					window.all_token_objects[tokenId].sync();
					if(window.TOKEN_OBJECTS[tokenId]){
						window.TOKEN_OBJECTS[tokenId].options.customCheckboxes = mapAllCheckedInputIndexes;
						window.TOKEN_OBJECTS[tokenId].place();
					} 
				}
				
			} else if (target && target.nodeName === 'INPUT' && target.type === 'number') {
				target.style.width = `${target.value.length+4}ch`;
			}
			
		})
	}

	display_note(id, statBlock = false, scrollTop=0, bringToFront=true){
		let self=this;
		let noteAlreadyOpen = $(`div.note[data-id='${id}']`).length>0;
		
		let note= noteAlreadyOpen ? $(`div.note[data-id='${id}']`) : $(`<div class='note' data-id='${id}'></div>`);
		const note_container = find_or_create_generic_draggable_window(`noteWindow_${id}`, self.notes[id].title, false, true, `div.note[data-id='${id}']`, "860px", "600px", undefined, undefined, false, 'input, button, .note-text', false, true, undefined, bringToFront)
		//to do adjust so these attr/classes are no longer needed - they are hold over from when we used dialog instead of our own draggable window
		note_container.attr("role", "dialog");
		note_container.addClass(['ui-dialog', 'ui-corner-all', 'ui-widget', 'ui-widget-content', 'ui-front', 'ui-draggable', 'ui-resizable'])
		note_container.find('.title_bar').off('dblclick.adjustClasses').on('dblclick.adjustClasses', function (event) {
			const isMinimized = $(this).hasClass('minimized');
			note_container.toggleClass(['ui-dialog', 'ui-corner-all', 'ui-widget', 'ui-widget-content', 'ui-front', 'ui-draggable', 'ui-resizable'], !isMinimized);
		});
		if(!noteAlreadyOpen){
			note_container.find('.title_bar').attr('title',self.notes[id].title);
			if(window.DM || self.notes[id].text.includes('.dnd-sheet')){
				let visibility_container=$("<div class='visibility-container'/>");

			
				if(window.DM ){
					let toggle_container = $(`<div class='visibility-toggle-container'></div`)

					let visibility_toggle=$("<input type='checkbox' name='allPlayers'/>");
					let visibility_row = $(`<div class='visibility_toggle_row'><label for='allPlayers'>All Players</label></div>`)
					visibility_row.append(visibility_toggle)
					toggle_container.append(visibility_row);
					visibility_toggle.change(function(){

						window.JOURNAL.note_visibility(id,visibility_toggle.is(":checked"));
						window.JOURNAL.build_journal();
						toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', visibility_toggle.is(":checked"));
						toggle_container.find(`input:not([name='allPlayers'])`).prop('checked', visibility_toggle.is(":checked"));
						
					
					});


					for(let i =0; i<window.playerUsers.length; i++){
						if(toggle_container.find(`input[name='${window.playerUsers[i].userId}']`).length == 0){
							let visibility_toggle=$(`<input type='checkbox' name='${window.playerUsers[i].userId}'/>`);
							let visibility_row = $(`<div class='visibility_toggle_row'><label for='${window.playerUsers[i].userId}'>${window.playerUsers[i].userName}</label></div>`)
							
							visibility_row.append(visibility_toggle)

							visibility_toggle.prop("checked",(self.notes[id]?.player instanceof Array && self.notes[id]?.player.includes(`${window.playerUsers[i].userId}`)));
							
							visibility_toggle.change(function(){
								let sharedUsers = toggle_container.find(`input:checked:not([name='allPlayers'])`).toArray().map(d => d.name);
								if(sharedUsers.length == 0)
									sharedUsers = false;
								window.JOURNAL.note_visibility(id,sharedUsers);
								window.JOURNAL.build_journal();
							});
							
							toggle_container.append(visibility_row);
						}
					}

					visibility_toggle.prop("checked",self.notes[id].player == true);
						
					if(visibility_toggle.is(":checked"))
						toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', true);
					else
						toggle_container.find(`input:not([name='allPlayers'])`).prop('disabled', false);
					
					
					let shareWithPlayer = $("<button class='share-player-visibility'>Share with players</button>");
					shareWithPlayer.append(toggle_container);
					visibility_container.append(shareWithPlayer);
					
					let popup_btn=$("<button>Force Open by Players</button>");
					
					popup_btn.click(function(){
						window.MB.sendMessage('custom/myVTT/note',{
								id: id,
								note:self.notes[id],
								popup: true,
							});
					});
					
					visibility_container.append(popup_btn);

					let force_close_popup_btn=$("<button>Force Closed by Players</button>")

					force_close_popup_btn.click(function(){
						window.MB.sendMessage('custom/myVTT/note',{
								id: id,
								note:self.notes[id],
								popup: false,
							});
					});

					visibility_container.append(force_close_popup_btn);
					
				}

				let edit_btn=$("<button>Edit</button>");
				edit_btn.click(function(){
					note_container.remove();
					window.JOURNAL.edit_note(id, statBlock);
				});
				
				visibility_container.append(edit_btn);
				
				note.append(visibility_container);
				
			}
		}
		let note_text = noteAlreadyOpen ? note.find('.note-text').first() : $("<div class='note-text'/>");
		if(noteAlreadyOpen){
			note_text.empty();
			const titleBarMinimized = note_container.find('.title_bar.minimized');
			if(titleBarMinimized.length>0){
				titleBarMinimized.dblclick(); // if note is minimized open it
			} else{
				note_container.css('display', '') // if note is hidden for popout this will display it
			}
		}
		note_text.append(self.notes[id].text); // valid tags are controlled by tinyMCE.init()
		$(note_text).find('.injected-input, .added-input-desc').remove();
		$(note_text).find('.add-input:not(.avtt-custom-tracker)').replaceWith((i, innerHtml) => {
			return innerHtml;
		});

		this.translateHtmlAndBlocks(note_text, id).then(() => {	
			add_journal_roll_buttons(note_text);
			this.add_journal_tooltip_targets(note_text);
			this.block_send_to_buttons(note_text);
			add_stat_block_hover(note_text);
			add_aoe_statblock_click(note_text);
			$(note_text).find('.add-input').each(function(){window.JOURNAL.addTrackedInputs($(this), {noteId: id})})
			this.add_input_event_listeners(note_text, id, window.TOKEN_OBJECTS[id] ? id : undefined);
			if (!noteAlreadyOpen) {
				note.append(note_text);
			}
			note.find("a").attr("target", "_blank");
			note_container.append(note);

			self.bindDisplayedNoteEvents(id, note, note_text, note_container);
			self.bindNotePopoutButton(id, note_container, statBlock);
			this.positionNotePins(id, note_text);
			note_text[0].scrollTop = scrollTop;
			
			if(note_text.find('.dnd-sheet').length>0){
				this.ensureEnclosingZWSP(note_text[0]);
				self.bindDndSheetTemplateEvents(id, note_text, note_container, {showControls: true});
				self.injectDisplayedNoteRollControls(id, note_text, note_container);
			}
		});	
		
	}
	injectDisplayedNoteRollControls(id, note_text, note_container){
		const titleBar = $(note_container).find('.title_bar').first();
		const noteText = $(note_text);
		const popoutStatControls = noteText.find('.avtt-popout-stat-controls').detach();
		titleBar.find('.avtt-note-roll-controls').remove();
		noteText.children('.avtt-note-roll-controls, .avtt-popout-stat-toolbar').remove();
		noteText.children('.avtt-note-roll-buff-pins').remove();
		if(noteText.find('.dnd-sheet').length === 0 || typeof build_buff_dropdown !== 'function')
			return;

		const dropdown = build_buff_dropdown({type: 'note', noteId: id}, true);
		const rollSettings = typeof build_note_roll_settings === 'function' ? build_note_roll_settings(id) : undefined;
		if(!dropdown && !rollSettings && popoutStatControls.length === 0)
			return;

		const controls = $(`<div class="avtt-note-roll-controls${titleBar.length === 0 ? ' avtt-statblock-buffs' : ''}"></div>`)
			.toggleClass('avtt-popout-stat-toolbar', popoutStatControls.length > 0)
			.append(dropdown, rollSettings, popoutStatControls);
		const uploadButton = titleBar.find('.upload_button').first();
		if(uploadButton.length > 0)
			uploadButton.after(controls);
		else if(titleBar.length > 0)
			titleBar.append(controls);
		else
			noteText.prepend(controls);

		const pinDisplay = $('<div class="avtt-note-roll-buff-pins"></div>').append($(dropdown).find('.avttBuffSheetPins').detach());
		if(titleBar.length > 0)
			noteText.prepend(pinDisplay);
		else
			controls.after(pinDisplay);
		const dropdownEntry = window.avttBuffDropdowns?.find(entry => entry.id === $(dropdown).attr('id'));
		if(dropdownEntry)
			dropdownEntry.pinContainer = pinDisplay;
	}
	add_journal_tooltip_targets(target){
		const monsterIds = [];
		$(target).find('.tooltip-hover').each(function(){
			const self = this;
			const $self = $(self);
			$self.css('display', 'inline-block');
			if($self.hasClass('note-tooltip')){
				let noteId = $self.attr('data-id');
				if(noteId.replace(/[-+*&<>]/gi, '') == $self.text().replace(/[-+*&<>\s]/gi, '')){
					noteId = Object.keys(window.JOURNAL.notes).filter(d=> window.JOURNAL.notes[d]?.title?.trim()?.toLowerCase()?.replace(/[-+*&<>\s]/gi, '')?.includes($self.text()?.trim()?.toLowerCase()?.replace(/[-+*&<>\s]/gi, '')))[0]
				}
					
				$self.off('click.openNote').on('click.openNote', function(event){
					event.preventDefault();
					event.stopPropagation();
					if(noteId != undefined)
						window.JOURNAL.display_note(noteId);		
				})
				if(window.JOURNAL.notes[noteId] != undefined){
					let noteHover = `<div>
						<div class="tooltip-header">
				       	 	<div class="tooltip-header-icon">
				            
					        	</div>
					        <div class="tooltip-header-text">
					            ${window.JOURNAL.notes[noteId].title}
					        </div>
					        <div class="tooltip-header-identifier tooltip-header-identifier-condition">
					           Note
					        </div>
			    		</div>
				   		<div class="tooltip-body note-text">
					        <div class="tooltip-body-description">
					            <div class="tooltip-body-description-text note-text">
					                ${window.JOURNAL.notes[noteId].text}
					            </div>
					        </div>
					    </div>
					</div>`

			
					let hoverNoteTimer;
					$self.on({
						'mouseover': function(e){
							hoverNoteTimer = setTimeout(function () {
								build_and_display_sidebar_flyout(e.clientY, async function (flyout) {
									setup_tooltip_flyout(flyout, noteHover, ['note-flyout'], e, {id: noteId})
						        });
				        	}, 500);		
						
						},
						'mouseout': function(e){
							clearTimeout(hoverNoteTimer)
							remove_tooltip(500, false);
						}
				
				    });
				}
				

				return;	
			}
			const addMonsterButton = function(){
				$self.css('display', 'inline-block')
				const monsterId = $self.attr('data-tooltip-href')?.match(/monsters\/(\d+)/i)?.[1];
				if(monsterId === undefined) return;
				$self.attr('data-monsterid', monsterId);
				monsterIds.push(monsterId);
				window.JOURNAL.addTokenDragToMonsterLink(self);
			}
			if($self.attr('href')?.match(/\/spells\/[0-9]|\/magic-items\/[0-9]|\/monsters\/[0-9]|\/sources\//gi)){
				$self.attr('data-moreinfo', `${$self.attr('href').replace(/[']/gi, "")}`);
			}
			if(!$self.hasClass('monster-tooltip')){
				window.JOURNAL.getDataTooltip($self.attr('href'), function(url, typeClass, isRitual){
					const matched = url.match(/\/(\d+)[^/]*-tooltip(\?.*)?$/i)
					if(matched){
						const tooltipId = matched[1];
						let newHref = $self.attr('href').split(/\/?(spells|magic-items|equipment|adventuring-gear|armor|weapons)\//gi);
						if(newHref.length>1)
							newHref[newHref.length-1] = newHref[newHref.length-1].replace('/','-');
						newHref = newHref.join('/')
						const newUrl = `${newHref.replace(/(\d+-)?([^/]*)(-tooltip)?(\?.*)?$/i, `${tooltipId}-$2`)}`;
						$self.attr('href', newUrl);
						if($self.attr('href')?.match(/\/spells\/[0-9]|\/magic-items\/[0-9]|\/monsters\/[0-9]|\/sources\//gi)){
							$self.attr('data-moreinfo', `${newUrl.replace(/[']/gi, "")}`);
						}
					}
					$self.attr('data-tooltip-href', url);
					if(['armor', 'weapons', 'adventuring-gear'].includes(typeClass)){
						const newHref = $self.attr('href').replace(/\/(adventuring-gear|armor|weapons)\//gi, `/equipment/`).replaceAll(/[()]/gi, ''); 
						$self.attr('href', newHref);
					}
					if(isRitual && $self.find('.ritual-icon-svg').length==0){
						const ritualIcon = $(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 12.17 14.83" class="ritual-icon-svg"><path fill="var(--font-color, #111)" d="M3,0H1.22A1.23,1.23,0,0,0,0,1.24V13.6a1.23,1.23,0,0,0,1.22,1.24H11.41a.77.77,0,0,0,.76-.77c0-.43-.34-1-.76-1H2.13c-.33,0-.61,0-.61-.34s.27-1,.61-1H11a1.23,1.23,0,0,0,1.22-1.24V1.24A1.23,1.23,0,0,0,11,0H3.08"></path><path fill="var(--background-color, #FFF)" d="M4.35,2.23A11.66,11.66,0,0,1,6.2,2.09a3.12,3.12,0,0,1,2.08.54A1.7,1.7,0,0,1,8.86,4,1.8,1.8,0,0,1,7.64,5.67v0A1.72,1.72,0,0,1,8.58,7a13.32,13.32,0,0,0,.53,1.88H7.84a9.62,9.62,0,0,1-.45-1.59c-.19-.88-.51-1.16-1.21-1.18H5.57V8.88H4.35Zm1.22,3H6.3c.83,0,1.35-.44,1.35-1.11S7.12,3,6.33,3a3.53,3.53,0,0,0-.76.06Z"></path></svg>`);         
						$self.append(ritualIcon)
					}
					
					$self.toggleClass(`${typeClass}-tooltip`, true);
					addMonsterButton();
				});	
			} else{
				addMonsterButton();
			}

		});
		if (monsterIds.length>0)
			fetch_and_cache_monsters(monsterIds);
	}
	addTokenDragToMonsterLink(target){
		const $target = $(target);
		const monsterId = $target.attr('data-monsterid');
		if (monsterId) {
			const defaultSize = window.CURRENT_SCENE_DATA.hpps / 1 / window.ZOOM;
			const tokenIcon = $(`<span class="material-symbols-outlined add-monster" style="user-select: none;display: inline-block;cursor: pointer;font-size: 91%;margin-left: 1px;padding-bottom: 3px;vertical-align: middle;">person_add</span>`)
			$target.after(tokenIcon);
			let tokenImgSrc;
			tokenIcon.off('pointerup.droptoken').on('pointerup.droptoken',function(event){
				if (window.cached_monster_items[monsterId]){
					create_and_place_token(window.cached_monster_items[monsterId], event.shiftKey)
					return;
				}
				fetch_and_cache_monsters([monsterId], function () {
					create_and_place_token(window.cached_monster_items[monsterId], event.shiftKey)
				});
			})
			if(target.ownerDocument === window.document){
				tokenIcon.draggable({
					addClasses: false,
					scroll: true,
					cursorAt: { left: 0, top: 0 },
					containment: "#windowContainment",
					distance: 5,
					appendTo: 'body',
					zIndex: 10000000,
					helper: (event) => {
						const helper = $(`<img class='draggable-token-creation' style='pointer-events:none;width:${defaultSize}; height:${defaultSize}'; src='${defaultAvatarUrl}'/>`)
						const setHelper = () => {
							tokenImgSrc = random_image_for_item(window.cached_monster_items[monsterId]);
							helper.attr("data-src", tokenImgSrc);
							if (tokenImgSrc.startsWith('above-bucket-not-a-url')) {
								getAvttStorageUrl(tokenImgSrc).then((url) => {
									helper.attr("src", url);
								})
							}
							else {
								helper.attr("src", tokenImgSrc);
							}
							let [helperWidth, helperHeight] = get_helper_size(window.cached_monster_items[monsterId])
							$(helper).css({
								'width': `${helperWidth}px`,
								'height': `${helperHeight}px`
							});
						}
						if (window.cached_monster_items[monsterId]) {
							setHelper();
							return helper;
						}
						fetch_and_cache_monsters([monsterId], function () {
							setHelper();
						});
						return helper;
					},
					start: function (event, ui) {
						$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));;
						window.orig_zoom = window.ZOOM;
					},
					drag: function (event, ui) {
						if (event.shiftKey) {	
							$(ui.helper).css("opacity", 0.5);
						} else {
							$(ui.helper).css("opacity", 1);
						}
						const setHelperPosition = () => {
							let [helperWidth, helperHeight] = get_helper_size(window.cached_monster_items[monsterId])
							ui.position = {
								left: (ui.position.left - (helperWidth / 2)),
								top: (ui.position.top - (helperHeight / 2))
							};
						}
						if (window.cached_monster_items[monsterId]) {
							setHelperPosition();
							return;
						}
					},
					stop: function (event, ui) {
						$(".iframeResizeCover").remove();
						let droppedOn = $(document.elementFromPoint(event.clientX, event.clientY));
						if (droppedOn.closest('#VTT').length > 0) {
							if (window.cached_monster_items[monsterId]) {
								create_and_place_token(window.cached_monster_items[monsterId], event.shiftKey, tokenImgSrc, event.pageX, event.pageY)
								return;
							}
							fetch_and_cache_monsters([monsterId], function () {
								create_and_place_token(window.cached_monster_items[monsterId], event.shiftKey)
							});
						}
					},
				})
			}

		}
	}
	
	async getDataTooltip(url, callback){
		if(url == "" || url == undefined) return;
		if(window.spellIdCache == undefined){
			window.spellIdCache = {};
		}
		const urlRegex = /^(https:\/\/)?((www\.)?dndbeyond\.com)?\/[a-zA-Z\-]+\/([0-9]+)/g;
		const urlType = /^(https:\/\/)?((www\.)?dndbeyond\.com)?\/([a-zA-Z\-]+)/g;
		let itemId = (url.matchAll(urlRegex).next().value) ? url.matchAll(urlRegex).next().value[4] : 0;
		let itemType = url.matchAll(urlType)?.next()?.value?.[4] ?? false;
		url = url.toLowerCase();
		if(itemType == false){
			noisy_log('invalid url for tooltip', url);
			return;
		}
	
		if(itemType == 'sources' || itemType == 'compendium')
			return 
		itemType = itemType == 'equipment' ? 'adventuring-gear' : itemType
		if(itemId == 0 || (['spells', 'magic-items', 'adventuring-gear'].includes(itemType) && get_avtt_setting_value('2024Tooltips'))){
			if(window.spellIdCache[url]){				
				callback(`www.dndbeyond.com/${window.spellIdCache[url].type}/${window.spellIdCache[url].id}-tooltip?disable-webm=1`, itemType.trim(), window.spellIdCache[url].isRitual);	
				return;
			}
			else if(itemId>0 && ['spells', 'magic-items', 'adventuring-gear'].includes(itemType)){       
				if(itemType == 'spells')
					itemId = getNonLegacySpellId({id: itemId});
				else if(itemType == 'magic-items' || itemType == 'adventuring-gear' || itemType == 'armor' || itemType == 'weapons'){
					const tooltipName = decodeURIComponent(url.split(/(magic-items|adventuring-gear|equipment|armor|weapons)\/\d+-/gi)[url.split(/(magic-items|adventuring-gear|equipment|armor|weapons)\/\d+-/gi).length-1].replaceAll('-', ' ')).replaceAll("’", "'");
					itemId = getNonLegacyItemId({id: itemId, tooltipName: tooltipName});
				}
					
			}
			else{
				if(url.includes('weapon-properties')){
					let splitUrl = url.split('/');
					let name = decodeURIComponent(splitUrl[splitUrl.length-1].replaceAll('-', ' ')).replaceAll("’", "'");
					itemId = window.ddbConfigJson.weaponProperties.filter(d=> d.name.toLowerCase().replaceAll('-', ' ').replaceAll("’", "'") == name.toLowerCase())[0]?.id
				}
				else if(window.SPELLS_CACHE && itemType == 'spells'){
					const splitUrl = url.split('spells/');
					const name = decodeURIComponent(splitUrl[splitUrl.length-1].replaceAll('-', ' ')).replaceAll("’", "'");
					const isLegacy = !get_avtt_setting_value('2024Tooltips');
					let spell = window.SPELLS_CACHE.filter(d => d.definition.name.toLowerCase() == name.toLowerCase() && (isLegacy || d.definition.isLegacy == isLegacy))
					if(!spell.length){
						noisy_log(3, `spell not found`, name, `isLegacy`, isLegacy);
						spell = window.SPELLS_CACHE.filter(d => d.definition.name.toLowerCase() == name.toLowerCase())
					}
					if(!spell.length){
						noisy_log(3, `spell not found`, name);
						return;
					}	
					itemId = `${spell[0].definition.id}-${splitUrl[splitUrl.length-1].replace('/', '-')}`;
				}
				else if(window.ITEMS_CACHE && (itemType == 'magic-items' || itemType == 'adventuring-gear' || itemType == 'armor' || itemType == 'weapons')){
					const splitUrl = url.split(/(magic-items|adventuring-gear|equipment|armor|weapons)\//gi);
					const name = decodeURIComponent(splitUrl[splitUrl.length-1].replaceAll('-', ' ')).replaceAll("’", "'");
					const isLegacy = !get_avtt_setting_value('2024Tooltips');
					let item = window.ITEMS_CACHE.filter(d => d.name.toLowerCase() == name.toLowerCase() && (isLegacy || d.isLegacy == isLegacy))
					if(!item.length){
						noisy_log(3, `item not found`, name, `isLegacy`, isLegacy);
						item = window.ITEMS_CACHE.filter(d => d.name.toLowerCase() == name.toLowerCase())
					}
					if(!item.length){
						noisy_log(3, `item not found`, name);
						return;
					}	
					const filterType = item[0].filterType.toLowerCase() == 'weapon' ? 'weapons' : item[0].filterType.toLowerCase() == 'armor' ? 'armor' : itemType;
					itemType = ['armor', 'weapons'].includes(filterType) ? filterType : itemType;
					itemId = `${item[0].id}-${splitUrl[splitUrl.length-1].replace('/', '-')}`;
				}
				else{	
					let itemPage = await $.get(url)		
					if($(itemPage).find('.b-breadcrumb-wrapper>.b-breadcrumb-item:last-of-type a').length>0){
						let splitUrl = $(itemPage).find('.b-breadcrumb-wrapper>.b-breadcrumb-item:last-of-type a').attr('href').split('/');
						itemId = parseInt(splitUrl[splitUrl.length-1]);
						itemType = $(itemPage).find('.details-container-content-description-text span:first-of-type')?.text()?.toLowerCase()?.includes('weapon') ? 'weapons' : url.includes('equipment') ? 'adventuring-gear' : itemType   
					}
					else {
						const regex = /window\.cobaltVcmList\.push\(\{.+id\:([0-9]+)/g;
						itemId = itemPage.matchAll(regex).next().value[1];	
					}
				}
						
			}	
		}
		const isRitual = itemType == 'spells' ? window.SPELLS_CACHE?.filter(d=> {
				let newItemId = itemId;
				if(typeof itemId == 'string') newItemId = itemId.replace(/(\d+)-.*/gi,'$1');
				return d.definition.id == newItemId
			})[0]?.definition.ritual 
			: false;
		
		if(itemType == 'adventuring-gear'){
			const splitUrl = url.split(/(adventuring-gear|equipment)\/\d+-/gi);		
			const name = decodeURIComponent(splitUrl[splitUrl.length-1].replaceAll('-', ' ')).replaceAll("’", "'");
				
			const filterType = itemType == 'adventuring-gear' ? window.ITEMS_CACHE?.flatMap(d=> {
				let newItemId = itemId;

				if(typeof itemId == 'string') newItemId = itemId.replace(/(\d+)-.*/gi,'$1')
				if(d.id == newItemId && d.name.toLowerCase() == name.toLowerCase()){
					if(d.filterType.toLowerCase() == 'weapon')
						return ['weapons'];
					else if(d.filterType.toLowerCase() == 'armor')
						return ['armor'];

				}
				return [];
			})[0]
			: false;	
			itemType = ['armor', 'weapons'].includes(filterType) ? filterType : itemType;
		}
		
		
		window.spellIdCache[url] = {id: itemId, type: itemType, isRitual};
		callback(`www.dndbeyond.com/${itemType}/${itemId}-tooltip?disable-webm=1`, itemType.trim(), isRitual);
	
	}
	async getNotes(){
	for(let note in window.JOURNAL.notes){
	        if(window.JOURNAL.notes[note].ddbsource){
            	await $.get(window.JOURNAL.notes[note].ddbsource, function(data){
            		cached_journal_items[note] = data.replace(/<style[^>]*>.*<\/style>/g, '').replace(/<script[^>]*>.*<\/script>/g, '').replace(/<[^>]+>/g, '').replace(/([\r\n]+ +)+/g, '');;                	
                });
	        }
	    }
	}
	block_send_to_buttons(target){
		const blocks = target.find('img:not(.mon-stat-block__separator-img), video, .text--quote-box, .rules-text, .block-torn-paper, .read-aloud-text, .dmScreenChunk, aside')

   		blocks.wrap(function(i){
			if($(this).closest('#lightbox').length > 0)
				return;
			
			const container = $(`<div class='note-text' style='position:relative;max-width: 100%;'></div>`)
			if(blocks[i] instanceof HTMLImageElement){
				container.css({
					'min-width': 'fit-content',
					'width': 'fit-content'
				});
				$(this).attr('href', $(this).attr('src'));
			}
			return container;
		});
		blocks.each((i, block) => {
			createSendPlayerButton(block, "login", block instanceof HTMLImageElement || block instanceof HTMLVideoElement || block.tagName === 'IMG' ||  block.tagName === 'VIDEO').insertAfter(block);			
		});

		const tables = target.find('table');
		const allDiceRegex = /(\d+)?d(?:100|20|12|10|8|6|4)((?:kh|kl|ro(<|<=|>|>=|=)|min=)\d+)*/g; // ([numbers]d[diceTypes]kh[numbers] or [numbers]d[diceTypes]kl[numbers]) or [numbers]d[diceTypes]
		if(allDiceRegex.test($(tables).find('tr:first-of-type>:first-child').text())){
			let result = $(tables).find(`tbody > tr td:last-of-type`);
			$(tables).find('td').css({
				'position': 'relative',
				'padding-right': '10px'
			});
			result.each((i, block) =>
				$(block).append(createSendPlayerButton(block, "login")));
		}
	}
				   
	replaceNoteEmbed(text, notesIncluded=[]){

		return text.replace(/\[note embed\](.*?)\[\/note\]/gi, function(m, m1){
    		let noteId = m1.replace(/\s/g, '-').split(';')[0];
        	let noteText = (m1.split(';')[1]) ? m1.split(';')[1] : m1;
        	if(noteId.replace(/[-+*&<>]/gi, '') == noteText.replace(/[-+*&<>\s]/gi, '')){
				noteId = Object.keys(window.JOURNAL.notes).filter(d=> window.JOURNAL.notes[d]?.title?.trim()?.toLowerCase()?.replace(/[-+*&<>\s]/gi, '')?.includes(noteText?.trim()?.toLowerCase()?.replace(/[-+*&<>\s]/gi, '')))[0]
			}
		
			if(window.JOURNAL.notes[noteId] != undefined){
				if(notesIncluded.includes(noteId))
					noteText = `<em style="color:#f00 !important">Warning: Note embeds that include parent notes are not supported to avoid infinite loop.</em>`;
				else{
					notesIncluded.push(noteId);
					noteText = window.JOURNAL.replaceNoteEmbed(window.JOURNAL.notes[noteId].text, notesIncluded);
				}
			}
			noteText = noteText.replace(/\[pin(.*?)id=([\w-]+?)(.*?)?\]([\s\S]+?)\[\/pin\]/gi,`<em style="color:#F00 !important">Warning: Pins do not function inside embeds</em>`)
        	return noteText;
        });
	}

	/**
	 * Import files and folders from AVTT file picker into journal
	 * Recursively processes folders and creates chapters with notes
	 * @param {Array} files - Array of file/folder objects from AVTT file picker
	 * @param {string} parentChapterId - Optional parent chapter ID, defaults to current chapter
	 */
	importFilesAndFolders = async function (files, parentChapterId = null) {
		const self = this;

		let targetParentId = parentChapterId;
		if (!targetParentId) {
			const importedFilesChapter = {
				title: 'Imported Files',
				collapsed: false,
				notes: [],
				id: uuid()
			};
			self.chapters.push(importedFilesChapter);
			targetParentId = importedFilesChapter.id;
		}

		const processFilesAndFolders = async (fileList, parentId) => {
			const createdNoteIds = [];

			for (let j = 0; j < fileList.length; j++) {
				const file = fileList[j];
				const new_note_title = file.name;

				if (file.type === 'FOLDER') {
					const newFolderID = uuid();
					const newFolder = {
						title: new_note_title,
						collapsed: false,
						notes: [],
						parentID: parentId,
						id: newFolderID
					};
					self.chapters.push(newFolder);

					try {
						const folderContents = await self.avttJournalCollectAssets(file.path);
						if (folderContents && folderContents.length > 0) {
							await processFilesAndFolders(folderContents, newFolderID);
						}
					} catch (error) {
						console.warn('Failed to load folder contents', file.path, error);
					}
					continue;
				}

				const link = file.link;
				const new_noteid = uuid();
				self.notes[new_noteid] = {
					title: new_note_title,
					text: `<p><span class=\"journal-site-embed\">${link}</span><p>`,
					player: false,
					plain: `${link}`
				};
				createdNoteIds.push(new_noteid);
			}

			// Add all created note IDs to parent chapter
			const parentChapter = self.chapters.find(ch => ch.id === parentId);
			if (parentChapter) {
				parentChapter.notes.push(...createdNoteIds);
			}

			return createdNoteIds;
		};

		await processFilesAndFolders(files, targetParentId);

		self.persist();
		self.build_journal();
	}
	avttJournalCollectAssets = async function (folderRelativePath) {
		const normalizedBase = avttNormalizeRelativePath(folderRelativePath);
		if (!normalizedBase) {
			return [];
		}
		const immediateChildren = [];
		let entries;
		try {
			entries = await avttGetFolderListingCached(normalizedBase);
		} catch (error) {
			console.warn('Failed to load AVTT journal folder listing', normalizedBase, error);
			return [];
		}
		if (!Array.isArray(entries)) {
			return [];
		}
		for (const entry of entries) {
			const keyValue = typeof entry === 'string' ? entry : entry?.Key || '';
			if (!keyValue) {
				continue;
			}
			let relativeKey = keyValue;
			if (typeof avttExtractRelativeKey === 'function') {
				relativeKey = avttExtractRelativeKey(keyValue);
			} else {
				const prefix = `${window.PATREON_ID}/`;
				relativeKey = keyValue.startsWith(prefix) ? keyValue.slice(prefix.length) : keyValue;
			}
			if (!relativeKey || !relativeKey.startsWith(normalizedBase)) {
				continue;
			}
			const isFolder = relativeKey.endsWith('/');
			const remainingPath = relativeKey.slice(normalizedBase.length).replace(/^\//, '').replace(/\/+$/, '');
			if (!remainingPath) {
				continue;
			}
			if (remainingPath.includes('/')) {
				continue;
			}
			const link = `above-bucket-not-a-url/${window.PATREON_ID}/${relativeKey}`;
			let displayName = "";
			if (isFolder) {
				const trimmed = relativeKey.replace(/\/+$/, "");
				const folderName = trimmed.split("/").filter(Boolean).pop() || trimmed;
				displayName = decodeURIComponent(folderName);
			} else {
				const fileName = relativeKey.split("/").filter(Boolean).pop() || relativeKey;
				displayName = decodeURIComponent(fileName.replace(/\.[^.]+$/, ""));
			}
			immediateChildren.push({
				link,
				name: displayName,
				path: relativeKey,
				type: (isFolder ? "FOLDER" : "")
			});
		}
		return immediateChildren;
	}
	async translateHtmlAndBlocks(target, displayNoteId, isStatBlock=true) {

		await embedDDBSection(target);

		if(window.ITEMS_CACHE != undefined){
			const equipmentBlock = target.find('.dnd-sheet .equipment-block');
			if(equipmentBlock.length > 0){
				const firstCells = equipmentBlock.find('table tbody tr td:is(:first-child:not(.table-row-drag-handle), .table-row-drag-handle+td)');
				for(let i=0; i<firstCells.length; i++){

					const cell = $(firstCells[i]);
					cell.attr('data-avtt-suggestion-type', 'equipment');
					if(cell.find('a').length > 0) continue;
					const text = cell.text();
					if(text.match(/(\[(magicitem|item)\])/gi) || text.trim() === '') continue;

					const isLegacy = !get_avtt_setting_value('2024Tooltips');
					let item = window.ITEMS_CACHE.filter(d => d.name.toLowerCase() == text.toLowerCase() && (isLegacy || d.isLegacy == isLegacy))
					if(!item.length){
						noisy_log(2, `item not found`, text, `isLegacy`, isLegacy);
						item = window.ITEMS_CACHE.filter(d => d.name.toLowerCase() == text.toLowerCase())
					}
					if(!item.length){
						noisy_log(2, `item not found`, text);
						continue;
					}
					
					const itemId = `${item[0].id}-${text.replace(/[\s\/\\]/g, '-')}`;
					const isMagic = item[0].magic;
					const {filterType } = item[0];
					
					const dataTooltipHref = `www.dndbeyond.com/${isMagic ? 'magic-items' : filterType.toLowerCase() == 'armor' ? 'armor' : filterType.toLowerCase() == 'weapon' ? 'weapons' : 'adventuring-gear'}/${itemId}-tooltip?disable-webm=1`;
					const href = `/${isMagic ? 'magic-items' : 'equipment'}/${itemId}`;
					const link = `<a class="tooltip-hover ${isMagic ? 'magic-item-tooltip' : 'item-tooltip adventuring-gear-tooltip'}" href="${href}" data-tooltip-href="${dataTooltipHref}">${text}</a>`;
					cell.html(link);
					this.populateDndSheetSuggestionDetails(cell, {type: isMagic ? 'Magic Item' : filterType || 'Item', raw: item[0]});
						

					

				}
			}
			
			const attacksBlock = target.find('.dnd-sheet .attacks-field');
			if(attacksBlock.length > 0){
				const firstCells = attacksBlock.find('table tbody tr td:is(:first-child:not(.table-row-drag-handle), .table-row-drag-handle+td)');
				for(let i=0; i<firstCells.length; i++){

					const cell = $(firstCells[i]);
					cell.attr('data-avtt-suggestion-type', 'attack');
					if(cell.find('a').length > 0) continue;
					const text = cell.text();
					if(text.match(/(\[(magicitem|item)\])/gi) || text.trim() === '') continue;
					let type = 'item';
					const isLegacy = !get_avtt_setting_value('2024Tooltips');
					let item = window.ITEMS_CACHE.filter(d => d.name.toLowerCase() == text.toLowerCase() && (isLegacy || d.isLegacy == isLegacy))
					if(!item.length){
						item = window.ITEMS_CACHE.filter(d => d.name.toLowerCase() == text.toLowerCase())
					}
					if(!item.length){
						item = window.SPELLS_CACHE?.filter(d => d.definition.name.toLowerCase() == text.toLowerCase() && (isLegacy || d.definition.isLegacy == isLegacy)) || []
						if(!item.length){
							item = window.SPELLS_CACHE?.filter(d => d.definition.name.toLowerCase() == text.toLowerCase()) || []
						}
						if(!item.length){
							noisy_log(3, `item/spell not found`, text);
							continue;
						}
						type = 'spell';
					}
					
					const itemId = `${type == 'spell' ? item[0].definition.id : item[0].id}-${text.replace(/[\s\/\\]/g, '-')}`;
					const rawItem = type == 'spell' ? item[0].definition : item[0];
					const isMagic = type != 'spell' && rawItem.magic;
					const { filterType } = rawItem;
					
					const dataTooltipHref = `www.dndbeyond.com/${type == 'spell' ? 'spells' : isMagic ? 'magic-items' : filterType?.toLowerCase() == 'armor' ? 'armor' : filterType?.toLowerCase() == 'weapon' ? 'weapons' : 'adventuring-gear'}/${itemId}-tooltip?disable-webm=1`;
					const href = `/${type == 'spell' ? 'spells' : isMagic ? 'magic-items' : 'equipment'}/${itemId}`;
					const link = `<a class="tooltip-hover ${type == 'spell' ? 'spell-tooltip' : isMagic ? 'magic-item-tooltip' : 'item-tooltip adventuring-gear-tooltip'}" href="${href}" data-tooltip-href="${dataTooltipHref}">${text}</a>`;
					cell.html(link);
					this.populateDndSheetSuggestionDetails(cell, {type: type == 'spell' ? 'Spell' : isMagic ? 'Magic Item' : filterType || 'Item', raw: rawItem});
				}
			}
		}

		let pastedButtons = target.find('.avtt-roll-button, [data-rolltype="recharge"], .integrated-dice__container, span[data-dicenotation]');
    	target.find('>style:first-of-type, >style#contentStyles').remove();
		target.find('.custom-stat.custom-image:not(:has(img))').remove();
		for(let i=0; i<pastedButtons.length; i++){
			$(pastedButtons[i]).replaceWith($(pastedButtons[i]).text());
		}
		let emStrong = target.find('p>em:first-of-type:has(strong), p>strong:first-of-type:has(em)');
		for(let i=0; i<emStrong.length; i++){
			if($(emStrong[i]).text().match(/recharge/gi))
				$(emStrong[i]).replaceWith($(emStrong[i]).text());
		}
		target.find('a.ignore-abovevtt-formating').wrap('<span class="ignore-abovevtt-formating"></span>')

		const trackerSpans = target.find('.note-tracker');
		for(let i=0; i<trackerSpans.length; i++){
			const currentSpan = $(trackerSpans[i]);
			const trackText = `[track]${trackerSpans[i].innerHTML}[/track]`
			currentSpan.html(trackText);
		}
		const embededIframes = target.find('iframe');
		for(let i=0; i<embededIframes.length; i++){
			if(embededIframes[i].src.includes("youtube")){
				embededIframes[i].src = embededIframes[i].src.replace(/youtube(-nocookie)?\.com/gi, 'youtube-nocookie.com');
			}
			else if(!embededIframes[i].src.startsWith(window.EXTENSION_PATH)){
				embededIframes[i].src = `${window.EXTENSION_PATH}iframe.html?src=${encodeURIComponent(embededIframes[i].src).replace(/'/g, '%27')}`;
			}
		}


    	let data = $(target).clone().html();

		//remove DDB tags if loading from DDB data eg. on the DM Screen
		data = data.replace(/\[rule\]|\[\/rule\]/gi, '');
		data = data.replace(/\[condition\]|\[\/condition\]/gi, '');
		data = data.replaceAll(/[\u200B-\u200D\uFEFF]|&(ZeroWidthSpace|#8203|#x200B);/gi, '');

		const pinRegex = /\[pin(.*?)\]([\s\S]+?)\[\/pin\]/gi;
		const pinMatches = [...data.matchAll(pinRegex)];
		const pinReplacements = await Promise.all(pinMatches.map(async function([m, m1, m2]){
			let label = '';
			let id;
			let image = '';
			if(m1.match(/id=([\w-]+?)(\s+?|[\w]+?=|$)/gi)){
				id = m1.matchAll(/id=([\w-]+?)(\s+?|[\w]+?=|$)/gi).next().value[1]
			}
			if(id == undefined)
			return `<p><em style="color: #F00 !important">Warning: Pin missing id. Ids should be unique Example: [pin id=idhere][/pin]<br><span style="padding-left: 20px;">Original text:${m}</span></em></p>`;
			if(m1.match(/label=(.*?)([\w]+?=|$)/gi)){
				label = m1.matchAll(/label=(.*?)([\w]+?=|$)/gi).next().value[1]
			}
			const imageMatch = m1.match(/(?:^|\s)img=(.*?)(?=\s+\w+=|$)/i);
			if(imageMatch){
				image = imageMatch[1].trim();
			}
			if(!image){
				image = 'https://drive.google.com/thumbnail?id=1excaNtaLfn_Hj5EHuH-h8iimpzC36i0M';
			}
			if(image.startsWith('above-bucket-not-a-url')){
				image = await getAvttStorageUrl(image);
			} else{
				image = await parse_img(image);
			}

			let text = m2;
			let noteId = '';
			if(text.match(/\[note( embed)?\](.*?)\[\/note\]/gi)){
				const insideText = text.matchAll(/\[note( embed)?\](.*?)\[\/note\]/gi).next().value[2];
				noteId = insideText.replace(/\s/g, '-').split(';')[0];
				text = (insideText.split(';')[1]) ? insideText.split(';')[1] : insideText;
			}
			return `<div class="note-pin" data-id="${id}" data-text="${text}" data-note="${noteId}" data-label="${label}" style="--pin-image:url(${image})"></div>`
		}));
		let pinOffset = 0;
		let replacedData = '';
		pinMatches.forEach((match, index) => {
			replacedData += data.slice(pinOffset, match.index) + pinReplacements[index];
			pinOffset = match.index + match[0].length;
		});
		data = replacedData + data.slice(pinOffset);

       	data = this.replaceNoteEmbed(data, [displayNoteId]);

		let lines = data.split(/(<br \/>|<br>|<p>|<\/p>|<div\b[^>]*>|<\/div>|\n)/gi);
        lines = lines.map((line, li) => {
            let input = line;

			if(isStatBlock == true)
            	input = general_statblock_formating(input);
        
            // Find cover rules
            input = input.replace(
                /(?<!]|;|#|\w|\-|<[^>]+)(hit dice|temporary hit points|inspiration|half cover|three-quarters cover|total cover|difficult terrain|falling|suffocating|lightly obscured|heavily obscured|climbing swimming crawling|surprise|flying|underwater|concentration)(?![^<]+>|\-|\w|\[)/gi,
                function(m){
                	if(m.startsWith('#') || m.startsWith('>'))
                		return m;
                	
					let rulesId = window.ddbConfigJson.rules.filter((d) => d.name.localeCompare(m, "en", { sensitivity: 'base' }) == 0)[0].id;
               		return `<a class="tooltip-hover condition-tooltip" href="/compendium/rules/basic-rules/combat#${m}" aria-haspopup="true" data-tooltip-href="//www.dndbeyond.com/rules/${rulesId}-tooltip" data-tooltip-json-href="//www.dndbeyond.com/conditions/${rulesId}/tooltip-json" target="_blank">${m}</a>`
                }
            );
            // Find conditions
            input = input.replace(
                /(?<!]|;|#|\w|<[^>]+)(blinded|charmed|deafened|exhaustion|frightened|grappled|incapacitated|invisible|paralyzed|petrified|poisoned|prone|restrained|stunned|unconscious)(?![^<]+>|\-|\w|\[)/gi,
                function(m){
                	if(m.startsWith('#') || m.startsWith('>'))
                		return m;
                	
					let conditionId = window.ddbConfigJson.conditions.filter((d) => d.definition.name.localeCompare(m, "en", { sensitivity: 'base' }) == 0)[0].definition.id;
               		return `<a class="tooltip-hover condition-tooltip" href="/compendium/rules/free-rules/rules-glossary${m}Condition" aria-haspopup="true" data-tooltip-href="//www.dndbeyond.com/conditions/${conditionId}-tooltip" data-tooltip-json-href="//www.dndbeyond.com/conditions/${conditionId}/tooltip-json" target="_blank">${m}</a>`
                }
            );
            // Find skills
            input = input.replace(
                /(?<!]|;|#|\-|\w|<[^>]+)(athletics|acrobatics|sleight of hand|stealth|arcana|history|investigation|nature|religion|animal handling|insight|medicine|perception|survival|deception|intimidation|performance|persuasion)(?![^<]+>|\-|\w|\[)/gi,
                function(m){

                	
					let skillId = window.ddbConfigJson.abilitySkills.filter((d) => d.name.localeCompare(m, "en", { sensitivity: 'base' }) == 0)[0].id;
               		return `<a class="tooltip-hover skill-tooltip" href="/compendium/rules/basic-rules/using-ability-scores#${m}" aria-haspopup="true" data-tooltip-href="//www.dndbeyond.com/skills/${skillId}-tooltip" data-tooltip-json-href="//www.dndbeyond.com/skills/${skillId}/tooltip-json" target="_blank">${m}</a>`
                }

            );
            // Find opportunity attacks
            input = input.replace(
                /(?<!]|;|#|\-|\w|<[^>]+)(opportunity attack)s(?![^<]+>|\[)|(?<!\]|;|#|<[^>]+)(opportunity attack)(?![^<]+>|\-|\w|\[)/gi,
                function(m){
               		return `<a class="tooltip-hover skill-tooltip" href="" aria-haspopup="true" data-tooltip-href="//www.dndbeyond.com/actions/1001-tooltip" data-tooltip-json-href="//www.dndbeyond.com/skills/1001/tooltip-json" target="_blank">${m}</a>`
                }
            );

            // Find senses
            input = input.replace(
                /(?<!]|;|#|\w|\-|<[^>]+)(truesight|blindsight|darkvision|tremorsense)(?![^<]+>|\-|\w|\[)/gi,
                 function(m){
                	
					 let senseId = window.ddbConfigJson.senses.filter((d) => d.name.localeCompare(m, "en", { sensitivity: 'base' }) == 0)[0].id;
               		return `<a class="tooltip-hover skill-tooltip" href="" aria-haspopup="true" data-tooltip-href="//www.dndbeyond.com/senses/${senseId}-tooltip" data-tooltip-json-href="//www.dndbeyond.com/skills/${senseId}/tooltip-json" target="_blank">${m}</a>`
                }
            );

            // Find actions
            input = input.replace(
                /(?<!]|;|#|\w|\-|<[^>]+)(attack action|magic action|dash|disengage|dodge|help|hide|ready|search|utilize|opportunity attack|grapple|shove|improvise|two-weapon fighting|interact with an object|study|influence)(?![^<]+>|\-|\w|\[)/gim,
                function(m){
                	let compare = m;
     				if(m.toLowerCase().includes(' action'))
     					compare = m.toLowerCase().replace(' action', '');
                	
					let actionId = window.ddbConfigJson.basicActions.filter((d) => d.name.localeCompare(compare, "en", { sensitivity: 'base' }) == 0)[0].id;
               		return `<a class="tooltip-hover skill-tooltip" href="" aria-haspopup="true" data-tooltip-href="//www.dndbeyond.com/actions/${actionId}-tooltip" data-tooltip-json-href="//www.dndbeyond.com/skills/${actionId}/tooltip-json" target="_blank">${m}</a>`
                }
            );

            // Add parens for escape dc
            input = input.replace(/ escape DC/g, ' (escape DC');
            input = input.replace(/(DC )(\d+) (\:|\.|,)/g, '$1$2)$3');
            // Fix parens for dice
            // e.g. (3d6 + 12) thunder
            input = input.replace(/\(?(\d+d\d+( \+ \d+)?)\)? ? (\w)/g, '($1) $3');
            // Try to find spells
            input = input.replace(
                / (the|a|an) (([\w]+ ?){1,4}) spell(\.|\:|,)/g,
                ' $1 [spell]$2[/spell] spell$4'
            );
            // another spell attempt
            input = input.replace(
                /casts (([\w]+ ?){1,4}),/g,
                'casts [spell]$1[/spell],'
            );
            // Search for spell casting section
            const spellcasting = lines.findIndex((l) =>
                l.match(/(?<!<[^>]+)Spellcasting([^.]+)?./g)
            );
            // If we find the section, loop through the levels
            if (
                spellcasting >= 0 &&
                spellcasting < li &&
                (input.match(/(?<!<[^>]+)At will:/gi) ||
                    input.match(/(?<!<[^>]+)Cantrips \(at will\):/gi) ||
                    input.match(/(?<!<[^>]+)(\d+\/day( each)?|\d+\w+ level \(\d+ slots?\))\:/gi))
            ) {
            	let eachNumberFound = (input.match(/(?<!<[^>]+)\d+\/day( each)?/gi)) ? parseInt(input.match(/(?<!<[^>]+)[0-9]+(?![0-9]?px)/gi)[0]) : undefined;
            	let slotsNumberFound = (input.match(/(?<!<[^>]+)\d+\w+ level \(\d+ slots?\)\:/gi)) ? parseInt(input.match(/(?<!<[^>]+)[0-9]+/gi)[1]) : undefined;
            	let spellLevelFound = (slotsNumberFound) ? input.match(/\d+\w+ level/gi)[0] : undefined;
				let isEach = eachNumberFound ? input.match(/(?<!<[^>]+)\d+\/day( each)?/i)[1] != undefined : false;
				let parts = input.replace(/<(?!\/?(?:span|a)\b)[^>]*>/gi, '').split(/((?<!<[^>]+):)/gi)
				parts[0] = `<strong>${parts[0]}`;
				parts[1] = `${parts[1]}</strong>`;
                for (let p=2; p<parts.length; p++) {
					const splitParts = parts[p].split(/(?<!<[^>]+),(?![^(]*\))/gm);
					for(let part in splitParts){
						let spellName = (splitParts[part].match(/^(\s+)?<[^>]+>/gi)) ? $(splitParts[part]).text() : splitParts[part].replace(/(\s+)?<[^>]+>/g, '').replace(/\s?\[spell\]\s?|\s?\[\/spell\]\s?/g, '').replace('[/spell]', '').replace(/\s|&nbsp;/g, '');
						if(splitParts[part].match(/^((\s+?)?(<a|<span))|^$/gi) && $(splitParts[part])?.is('a, span[data-spell], span.ignore-abovevtt-formating:has(a.tooltip-hover)')){
							if(isEach){
								splitParts[part] = `<span class="add-input each" data-number="${eachNumberFound}" data-spell="${spellName}">${splitParts[part]}</span>`
							}
							continue;
						}
						splitParts[part] = splitParts[part].replace(/<(\/)?[^>]+>/gi, '')
						
						if(!(splitParts[part].match(/^\s*(<|\[spell\])/gi)) && splitParts[part] && typeof splitParts[part] === 'string') {
							splitParts[part] = splitParts[part].split('<')[0]
								.replace(/^/gm, `[spell]`)
								.replace(/( \(|(?<!\))$)/gm, `[/spell]$1`);
						}

						if(isEach){
							splitParts[part] = `<span class="add-input each" data-number="${eachNumberFound}" data-spell="${spellName}">${splitParts[part]}</span>`
						}
					}
					parts[p] = splitParts.join(', ');

                }

               	input = parts.join('');
                if(slotsNumberFound){
                	input = `<span class="add-input slots" data-number="${slotsNumberFound}" data-spell="${spellLevelFound}">${input}</span>`
                } else if(eachNumberFound && !isEach){
                	input = `<span class="add-input each perday" data-number="${eachNumberFound}" data-spell="spellPerDay${eachNumberFound}">${input}</span>`
                }
			}

            input = input.replace(/\[language=(.*?)\](.*?)\[\/language\]/g, function(m, language, languageText){
            	languageText = languageText.replace(/<\/?p>/g, '');   	


            	if (!window.DM && language != undefined) {
					const knownLanguages = get_my_known_languages().map(language => language.toLowerCase())
					if (!knownLanguages.includes(language.toLowerCase())) {
						const container = $("<div>").html(languageText);
						const elements = container.find("*").add(container);
						const textNodes = elements.contents().not(elements);
						textNodes.each(function () {
							let newText = this.nodeValue.replaceAll(/[\w\d]/gi, (n) => String.fromCharCode(97 + Math.floor(Math.random() * 26)));
							$(document.createTextNode(newText)).insertBefore(this);
							$(this).remove();
						});
						languageText = container.html();
					}
				}

                return `${languageText}`
            })
			input = input.replace(/\[prof\s*(\d*)\]/gi, function(m, m1){
				const state = isNaN(parseInt(m1)) ?  0 : parseInt(m1) % 4;
				return `<span data-state="${state}" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>`;
			});
			input = input.replace(/\[checkbox checked\]/gi, `<input type="checkbox" checked>`);
			input = input.replace(/\[checkbox\]/gi, `<input type="checkbox">`);
            input = input.replace(/\[note\](.*?)\[\/note\]/g, function(m){
            	let note = m.replace(/<\/?p>/g, '').replace(/\s?\[note\]\s?|\s?\[\/note\]\s?/g, '').replace('[/note]', '');   	
            	const noteId = note.replace(/\s/g, '-').split(';')[0];
            	note = (note.split(';')[1]) ? note.split(';')[1] : note;
                return `<a class="tooltip-hover note-tooltip" data-id=${noteId}>${note}</a>`
            })
            input = input.replace(/\[spell\](.*?)\[\/spell\]/g, function(m){
            	let spell = m.replace(/<\/?p>/g, '').replace(/\s?\[spell\]\s?|\s?\[\/spell\]\s?/g, '').replace('[/spell]', '');   	
            	const spellUrl = spell.replace(/\s/g, '-').split(';')[0];
            	spell = (spell.split(';')[1]) ? spell.split(';')[1] : spell;
                return `<a class="tooltip-hover spell-tooltip" href="https://www.dndbeyond.com/spells/${spellUrl}" aria-haspopup="true" target="_blank">${spell}</a>`
            })
             input = input.replace(/\[item\](.*?)\[\/item\]/g, function(m){
            	let item = m.replace(/<\/?p>/g, '').replace(/\s?\[item\]\s?|\s?\[\/item\]\s?/g, '').replace('[/item]', '');   	
            	const itemUrl = item.replace(/\s/g, '-').split(';')[0];;
            	item = (item.split(';')[1]) ? item.split(';')[1] : item;
                return `<a class="tooltip-hover item-tooltip" href="https://www.dndbeyond.com/equipment/${itemUrl}" aria-haspopup="true" target="_blank">${item}</a>`
            })
               input = input.replace(/\[wprop\](.*?)\[\/wprop\]/g, function(m){
            	let wprop = m.replace(/<\/?p>/g, '').replace(/\s?\[wprop\]\s?|\s?\[\/wprop\]\s?/g, '').replace('[/wprop]', '');   	
            	const wpropUrl = wprop.replace(/\s/g, '-').split(';')[0];;
            	wprop = (wprop.split(';')[1]) ? wprop.split(';')[1] : wprop;
                return `<a class="tooltip-hover wprop-tooltip" href="https://www.dndbeyond.com/weapon-properties/${wpropUrl}" aria-haspopup="true" target="_blank">${wprop}</a>`
            })
            input = input.replace(/\[roll\](.*?)\[\/roll\]/g, function(m){
            	let roll = m.replace(/<\/?p>/g, '').replace(/\s?\[roll\]\s?|\s?\[\/roll\]\s?/g, '').replace('[/roll]', '');   	
                return `<span class="abovevtt-slash-command-journal">${roll}</span>`
            })

            

            input = input.replace(/\[monster\](.*?)\[\/monster\]/g, function(m){
            	let spell = m.replace(/<\/?p>/g, '').replace(/\s?\[monster\]\s?|\s?\[\/monster\]\s?/g, '').replace('[/monster]', '');   	
            	const spellUrl = spell.replace(/\s/g, '-').split(';')[0];
            	spell = (spell.split(';')[1]) ? spell.split(';')[1] : spell;
                return `<a class="tooltip-hover monster-tooltip" href="https://www.dndbeyond.com/monsters/${spellUrl}" aria-haspopup="true" target="_blank">${spell}</a>`
            })

            input = input.replace(/\[magicItem\](.*?)\[\/magicItem\]/g, function(m){
            	let spell = m.replace(/<\/?p>/g, '').replace(/\s?\[magicItem\]\s?|\s?\[\/magicItem\]\s?/g, '').replace('[/magicItem]', '');   	
            	const spellUrl = spell.replace(/\s/g, '-').split(';')[0];
            	spell = (spell.split(';')[1]) ? spell.split(';')[1] : spell;
                return `<a class="tooltip-hover magic-item-tooltip" href="https://www.dndbeyond.com/magic-items/${spellUrl}" aria-haspopup="true" target="_blank">${spell}</a>`
            })

            input = input.replace(/\[source\](.*?)\[\/source\]/g, function(m){
            	let source = m.replace(/<\/?p>/g, '').replace(/\s?\[source\]\s?|\s?\[\/source\]\s?/g, '').replace('[/source]', '');   	
            	const sourceUrl = source.replace(/\s/g, '-').split(';')[0];
            	source = (source.split(';')[1]) ? source.split(';')[1] : source;
                return `<a class="tooltip-hover source-tooltip" href="${sourceUrl}" aria-haspopup="true" target="_blank">${source}</a>`
            })

            input = input.replace(/\[track\](.*?[a-zA-Z\s]+.*?[\d]+.*?)\[\/track\]/g, function(m, m1){
				const currentSpan = $(`<div>${m1}</div>`);
				currentSpan.find('a.ignore-abovevtt-formating, .ignore-abovevtt-formating:has(a)').removeClass('ignore-abovevtt-formating');
				const trackText = currentSpan.text().replace(/([a-zA-Z\s]+)([\d]+)/gi, function(m, m1, m2){
					return `<span>${m1}</span><span class="add-input each avtt-custom-tracker" data-number="${m2}" data-spell="${m1}"></span>`
				})
				const children = currentSpan.find('*');
				if (children.length>0) {
					currentSpan.contents().each(function () {
						if (this.nodeType === 3) { // Text node
							$(this).remove();
						}
					});
					children.last().empty()
					children.last().append(trackText);
				}
				else{
					currentSpan.empty();
					currentSpan.append(trackText);
				}
				return currentSpan[0].innerHTML;
            })		
 			input = input.replace(/\[track id=([a-zA-Z\s]+)\]([\d]+)\[\/track\]/g, function(m, m1, m2){
				return `<span class="add-input each avtt-custom-tracker" data-number="${m2}" data-spell="${m1}"></span>`
			})
            	
            input = input.replace(/\&nbsp\;/g, ' ');
            // Replace quotes to entity
            input = input.replace(/\'/g, '&rsquo;');
            return input;
        });


	    let newHtml = lines.join('');
			
	    let ignoreFormatting = $(data).find('.ignore-abovevtt-formating');
	
		let $newHTML = $(newHtml);
		
		
		const aboveSrc = $newHTML.find(`[src*='above-bucket']:not([src*='?src=above-bucket']), [href*='above-bucket']`);
		for (let i = 0; i < aboveSrc.length; i++) {
			const currTarget = aboveSrc[i];
			const src = decodeURI(currTarget.src).replaceAll("’", "'");
			const href = decodeURI(currTarget.href).replaceAll("’", "'");
			if (src?.match(/.*?above-bucket-not-a-url\/(.*?)/gi)) {
				let url = src.replace(/.*?above-bucket-not-a-url\/(.*?)/gi, '$1')
				url = await getAvttStorageUrl(url, true);
				if ($(currTarget).is('source') && $(currTarget).parent().is('video')) {
					const parentVideo = $(currTarget).parent('video');
					parentVideo.attr('src', url);
					$(currTarget).remove();
				}
				else{
					$(currTarget).attr('src', url);
				}
				
				
			}
			else if (href?.match(/.*?above-bucket-not-a-url\/(.*?)/gi)) {
				let url = href.replace(/.*?above-bucket-not-a-url\/(.*?)/gi, '$1')
				url = await getAvttStorageUrl(decodeURI(url), true);
				$(currTarget).attr('href', url);
			}
		}

		const iframes = $newHTML.find('.journal-site-embed')
		for (let i = 0; i < iframes.length; i++) {
			let url = $(iframes[i]).text().replaceAll("’", "'");
			if (url?.includes('dropbox.com')) {
				url = url.replace('dl=0', 'raw=1')
			}
			else if (url?.match(/drive\.google\.com.*\/view\?usp=/gi)) {
				url = url.replace(/view\?usp=/gi, 'preview?usp=')
			} else if (url?.match(/youtube.com/gi)) {
				url = url.replace("youtube.com", "youtube-nocookie.com");
				url = url.replace(/watch\?v=(.*)/gi, 'embed/$1');
			} else if (url?.startsWith('above-bucket-not-a-url')) {
				url = await getAvttStorageUrl(url, true);
			}
			
			const newFrame = $(`<iframe class='journal-site-embed'
						src='${window.EXTENSION_PATH}iframe.html?src=${encodeURIComponent(url).replace(/'/g, '%27')}'
						allowfullscreen
						webkitallowfullscreen
						mozallowfullscreen></iframe>`)
			$(iframes[i]).replaceWith(newFrame);
		}

		const avttIframes = $newHTML.find('iframe[src*="src=above-bucket-not-a-url"]');
		for (let i = 0; i < avttIframes.length; i++) {
			const currSrc = avttIframes[i].src.replaceAll("’", "'");
			const urlParams = new URLSearchParams(currSrc.split('?')[1]);
			const origSrc = urlParams.get('src');
			const src = await getAvttStorageUrl(origSrc, true);
			avttIframes[i].src = `${window.EXTENSION_PATH}iframe.html?src=${encodeURIComponent(src).replace(/'/g, '%27')}`;
		}
		const avttImages = $newHTML.find('img[data-src*="above-bucket-not-a-url"]')

		for(let i = 0; i < avttImages.length; i++){
			const dataSrc = avttImages[i].getAttribute('data-src').replaceAll("’", "'")
			const src = await getAvttStorageUrl(dataSrc, true);
			avttImages[i].src = src;
			avttImages[i].href = src;
		}
	    $newHTML.find('.ignore-abovevtt-formating').each(function(index){
			$(this).empty().append(ignoreFormatting[index].innerHTML);
	    })
		$newHTML.find('a:empty, button:empty').remove();

        $(target).html($newHTML);

		const partyLootTable = $(target).find('.party-item-table');
		for (let i = 0; i < partyLootTable.length; i++) {
			const currTable = $(partyLootTable[i]);
			const rows = currTable.find('tbody tr');
			rows.each(function () {
				
				const link = $(this).find('.item-link-cell a');
				const targetLink = link.length>0 ? link.attr('href') :
									$(this).find('.item-link-cell')?.text();

				const idNameMatch = targetLink?.match(/https.*\/(\d*?)\-(.*)?$/i);
				
				let itemId = link.length > 0 
								? targetLink?.match(/\/(\d*?)\-.*?$/i)?.[1] 
								: idNameMatch?.[1];

				const name = link.length > 0
								? link.text()
									: idNameMatch?.[2].replace(/\-/g, ' ').replace(/\d+$/gi, '').trim();

				const quantityCell = $(this).find('.item-quantity-cell');
				const quantity = parseInt($(this).find('.item-quantity-cell').text());
				const itemAddCell = $(this).find('.item-add-cell');
				if(!itemId){
					$(this).find('.item-link-cell').html(targetLink);	
					const currencies = ['cp','sp','ep','gp','pp'];
					const data ={};
					
					for(const currency of currencies){
						const currencyExists = targetLink?.toLowerCase()?.match(new RegExp(`([+-]?\\d+)([\\s]+)?${currency}([\\s,]?|$)`, 'i'))
						if(currencyExists){
							const amount = parseInt(currencyExists[1]);	
							data[currency] = amount;
						}
					}
					const descriptionCell = $(this).find('.item-description-cell');
					
					

					
					if(Object.keys(data).length == 0){
						const descriptionText = descriptionCell.text();
						const delimiters = /(notes:|cost:|weight:)/gi;
						const splitDescription = descriptionText.split(delimiters).map(s => s.trim()).filter(s => s.length > 0);
						const costIndex = splitDescription.findIndex(e => e.toLowerCase() == 'cost:');
						const cost = (costIndex >= 0 && splitDescription.length > costIndex + 1) ? splitDescription[costIndex + 1] : null;
						const weightIndex = splitDescription.findIndex(e => e.toLowerCase() == 'weight:');
						const weight = (weightIndex >= 0 && splitDescription.length > weightIndex + 1) ? splitDescription[weightIndex + 1] : null;
						const notesIndex = splitDescription.findIndex(e => e.toLowerCase() == 'notes:');
						const notes = (notesIndex >= 0 && splitDescription.length > notesIndex + 1) ? splitDescription[notesIndex + 1] : null;		
						
						splitDescription.splice(Math.min(costIndex >= 0 ? costIndex : Infinity, weightIndex >= 0 ? weightIndex : Infinity, notesIndex >= 0 ? notesIndex : Infinity), splitDescription.length);
						const description = splitDescription.join(' ').trim();
						
						const customItem = {
							name: targetLink,
							description,
							cost,
							weight,
							notes
						};
						const button = $(`<button class="item-add-button ignore-abovevtt-formating" data-custom-item='${JSON.stringify(customItem)}' title="Add ${targetLink} to Party Loot">+</button>`);
						itemAddCell.empty().append(button);
					}
					else {
						descriptionCell.html('');
						
						const button = $(`<button class="item-add-button ignore-abovevtt-formating" data-currency='${JSON.stringify(data)}' title="Add ${targetLink} to Party Loot">+</button>`);
						itemAddCell.empty().append(button);
					}
			
				}
				
				if (itemId && window.ITEMS_CACHE) {
					const itemData = find_items_in_cache_by_id_and_name([{ id:itemId, name }]);
					if (itemData.length>0) {
						const descriptionCell = $(this).find('.item-description-cell');
						descriptionCell.html(itemData[0].description);
						if(link.length == 0){
							const itemLink = $(`<a href="${targetLink?.match(/https.*\/\d*?\-.*?$/i)?.[0]}" class='tooltip-hover no-border ignore-abovevtt-formating'>${itemData[0].name}</a>`);
							$(this).find('.item-link-cell').empty().append(itemLink);
						}
						
						
						const button = $(`<button class="item-add-button ignore-abovevtt-formating" data-quantity="${quantity}" data-id="${itemId}" title="Add ${itemData[0].name} to Party Loot">+</button>`);
						itemAddCell.empty().append(button);
					}
				}
				quantityCell.html(`<span class="add-input player-disabled each" data-number="${quantity}" data-spell="${targetLink}"></span>`);
				itemAddCell.append(`<input type="number" class="item-quantity-take-input" min="0" max="${quantity}" value="${quantity}" style="width: 50px; margin-left: 5px;" />`);
			});
		}
		if (partyLootTable.length > 0){
			if(partyLootTable.hasClass('shop')){
				const ppSVG = `<span aria-label="Platinum" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path d="m9.95662 3.30735c.16878-.19532.41258-.30735.66898-.30735h2.7488c.2564 0 .5002.11203.669.30735l5.7367 6.63816c.1418.16409.2199.37469.2199.59269v2.9236c0 .218-.0781.4286-.2199.5927l-5.7367 6.6382c-.1688.1953-.4126.3073-.669.3073h-2.7488c-.2564 0-.5002-.112-.66899-.3073l-5.73668-6.6382c-.14178-.1641-.21993-.3747-.21993-.5927v-2.9236c0-.218.07815-.4286.21993-.59269z" fill="#b5b5b5"></path><path d="m10.8356 18.1585-5.08818-5.8151c-.1595-.1823-.24742-.4162-.24742-.6585v1c0 .2423.08792.4762.24742.6585l5.08818 5.8151c.1899.217.4642.3415.7526.3415h.8236c.2884 0 .5627-.1245.7526-.3415l5.0882-5.8151c.1595-.1823.2474-.4162.2474-.6585v-1c0 .2423-.0879.4762-.2474.6585l-5.0882 5.8151c-.1899.217-.4642.3415-.7526.3415h-.8236c-.2884 0-.5627-.1245-.7526-.3415z" fill="#a3a3a3"></path><path clip-rule="evenodd" d="m11.5882 4.5c-.2884 0-.5627.12448-.7526.34149l-5.08818 5.81511c-.1595.1823-.24742.4163-.24742.6585v1.3698c0 .2422.08792.4762.24742.6585l5.08818 5.8151c.1899.217.4642.3415.7526.3415h.8236c.2884 0 .5627-.1245.7526-.3415l5.0882-5.8151c.1595-.1823.2474-.4163.2474-.6585v-1.3698c0-.2423-.0879-.4762-.2474-.6585l-5.0882-5.8151c-.1899-.21702-.4642-.3415-.7526-.3415zm-1.1344-2.5c-.2884 0-.56272.12448-.75261.34149l-6.45377 7.37574c-.1595.18229-.24742.41627-.24742.65847v3.2486c0 .2422.08792.4762.24742.6585l6.45377 7.3757c.18989.217.46421.3415.75261.3415h3.0924c.2884 0 .5627-.1245.7526-.3415l6.4538-7.3757c.1595-.1823.2474-.4163.2474-.6585v-3.2486c0-.2422-.0879-.47618-.2474-.65847l-6.4538-7.37573c-.1899-.21702-.4642-.3415-.7526-.3415z" fill="#949494" fill-rule="evenodd"></path><path d="m10.2929 9.12132c-.39053-.39052-.39053-1.02369 0-1.41421l1.2463-1.41422c.3905-.39052 1.0237-.39052 1.4142 0l3.6679 4.29291c.3905.3905.3905 1.0237 0 1.4142l-1.4142 1.4142c-.3905.3905-1.0237.3905-1.4142 0z" fill="#dcdcdc"></path><path d="m8.34764 10.2442c.42128-.36072 1.05967-.31674 1.42589.0983l1.25207 1.3511c.3662.415.3216 1.0439-.0997 1.4046-.4213.3608-1.05969.3168-1.4259-.0982l-1.25207-1.3511c-.36621-.415-.32157-1.0439.09971-1.4047z" fill="#ccc"></path><path d="m11.9999 2.47315c.3413-.26295 1.5-.37315 2 .02685l4 4.5c.3662.37344.3216.93932-.0997 1.26394s-1.0597.28505-1.4259-.08838c0 0-2.74-3.30604-3.5744-3.98415-.3682-.29925-.7065-.1553-.9997-.45432-.2932-.29901-.2416-1.00098.0997-1.26394z" fill="#ccc"></path><circle cx="18.6001" cy="9.25" fill="#b5b5b5" r="1"></circle></svg></span>`;
				const gpSVG = `<span aria-label="Gold" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path d="m4 4.5c0-.27615.22385-.5.5-.5h15c.2761 0 .5.22385.5.5v1c0 .27615-.2239.5-.5.5 0 0-2 2.32653-2 6 0 3.6735 2 6 2 6 .2761 0 .5.2239.5.5v1c0 .2761-.2239.5-.5.5h-15c-.27615 0-.5-.2239-.5-.5v-1c0-.2761.22385-.5.5-.5 0 0 2-1.8673 2-6 0-4.13265-2-6-2-6-.27615 0-.5-.22385-.5-.5z" fill="#dd970e"></path><path d="m9.99993 12c0-.6216-.03345-1.2128-.09414-1.7735l4.11311 1.0283c-.002.04-.0039.0802-.0056.1205l-4.07254 2.0363c.03844-.4517.05917-.9222.05917-1.4116z" fill="#eca825"></path><path d="m9.79321 14.6034 4.21509-2.1076c.0516 1.5192.3351 2.8657.7046 4.0042h-5.36158c.17845-.5819.33016-1.214.44189-1.8966z" fill="#eca825"></path><path d="m14.0189 11.2548-4.11311-1.0283c-.10897-1.00676-.30575-1.91549-.55447-2.7265h5.36158c-.3492 1.07581-.6215 2.3373-.694 3.7548z" fill="#ffb72c"></path><path d="m6.26343 5.5h11.54557c-.1777.29323-.3708.64106-.5624 1.0399-.0702.14609-.1404.29953-.2097.4601h-9.99142c-.10248-.24281-.20889-.47037-.31689-.68278-.15543-.30571-.31301-.57786-.46516-.81722z" fill="#eca825"></path><path clip-rule="evenodd" d="m17.8089 5.5h-11.54556c.15215.23936.30973.51151.46516.81722.66607 1.31004 1.2715 3.19617 1.2715 5.68278 0 2.4866-.60543 4.3727-1.2715 5.6828-.15543.3057-.31301.5778-.46516.8172h11.54556c-.1777-.2932-.3708-.6411-.5624-1.0399-.6216-1.2941-1.2465-3.1649-1.2465-5.4601 0-2.29517.6249-4.166 1.2465-5.4601.1916-.39884.3847-.74667.5624-1.0399zm2.6911 12.5s-2-2.3265-2-6c0-3.67347 2-6 2-6 .2761 0 .5-.22385.5-.5v-2c0-.27615-.2239-.5-.5-.5h-17c-.27615 0-.5.22385-.5.5v2c0 .27615.22385.5.5.5 0 0 2 1.86735 2 6 0 4.1327-2 6-2 6-.27615 0-.5.2239-.5.5v2c0 .2761.22385.5.5.5h17c.2761 0 .5-.2239.5-.5v-2c0-.2761-.2239-.5-.5-.5z" fill="#c78727" fill-rule="evenodd"></path><path d="m8 4.25c0-.41421.33579-.75.75-.75h11c.4142 0 .75.33579.75.75s-.3358.75-.75.75h-11c-.41421 0-.75-.33579-.75-.75z" fill="#ffb72c"></path><circle cx="6.75" cy="4.25" fill="#eca825" r=".75"></circle></svg></span>`;
				const epSVG = `<span aria-label="Electrum" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path clip-rule="evenodd" d="m7.32745 3c-.42911 0-.84556.13554-1.16546.42156-1.20722 1.07938-4.16199 4.17139-4.16199 8.57844 0 4.407 2.95477 7.4991 4.16199 8.5784.3199.2861.73635.4216 1.16547.4216h9.34504c.4292 0 .8456-.1355 1.1655-.4216 1.2072-1.0793 4.162-4.1714 4.162-8.5784 0-4.40704-2.9548-7.49906-4.162-8.57844-.3199-.28602-.7363-.42156-1.1655-.42156zm4.67255 14.25c.6904 0 1.25-.5596 1.25-1.25s-.5596-1.25-1.25-1.25-1.25.5596-1.25 1.25.5596 1.25 1.25 1.25z" fill="#8a9eac" fill-rule="evenodd"></path><path d="m7.03711 16.9284c.34586.3796.84504.5716 1.35854.5716h7.20875c.5134 0 1.0126-.192 1.3585-.5716 1.0485-1.1506 2.3552-3.0498 2.5198-5.4284.0114.1644.0173.3311.0173.5 0 2.6125-1.4162 4.6983-2.5371 5.9284-.3459.3796-.845.5716-1.3585.5716h-7.20875c-.5135 0-1.01268-.192-1.35854-.5716-1.12095-1.2301-2.53711-3.3159-2.53711-5.9284 0-.1689.00592-.3356.01729-.5.16458 2.3786 1.47133 4.2778 2.51982 5.4284z" fill="#6d7f8c"></path><path d="m14.7246 16.375c-.1829 1.3414-1.333 2.375-2.7246 2.375s-2.54175-1.0336-2.72465-2.375c-.01671.1226-.02535.2478-.02535.375 0 1.5188 1.2312 2.75 2.75 2.75s2.75-1.2312 2.75-2.75c0-.1272-.0086-.2524-.0254-.375z" fill="#6d7f8c"></path><path clip-rule="evenodd" d="m14.75 16c0 1.5188-1.2312 2.75-2.75 2.75s-2.75-1.2312-2.75-2.75 1.2312-2.75 2.75-2.75 2.75 1.2312 2.75 2.75zm-2.75 1.25c.6904 0 1.25-.5596 1.25-1.25s-.5596-1.25-1.25-1.25-1.25.5596-1.25 1.25.5596 1.25 1.25 1.25z" fill="#7c8d99" fill-rule="evenodd"></path><circle cx="12" cy="16" fill="#8697a3" fill-opacity=".5" r="1.25"></circle><path clip-rule="evenodd" d="m8.39565 5.5c-.5135 0-1.01268.19203-1.35854.57159-1.12095 1.23016-2.53711 3.31587-2.53711 5.92841 0 2.6125 1.41616 4.6983 2.53711 5.9284.34586.3796.84504.5716 1.35854.5716h7.20875c.5135 0 1.0126-.192 1.3585-.5716 1.1209-1.2301 2.5371-3.3159 2.5371-5.9284 0-2.61254-1.4162-4.69825-2.5371-5.92841-.3459-.37956-.8451-.57159-1.3585-.57159zm-1.0682-2.5c-.42911 0-.84556.13554-1.16546.42156-1.20722 1.07938-4.16199 4.17139-4.16199 8.57844 0 4.407 2.95477 7.4991 4.16199 8.5784.3199.2861.73635.4216 1.16547.4216h9.34504c.4292 0 .8456-.1355 1.1655-.4216 1.2072-1.0793 4.162-4.1714 4.162-8.5784 0-4.40704-2.9548-7.49906-4.162-8.57844-.3199-.28602-.7363-.42156-1.1655-.42156z" fill="#7c8d99" fill-rule="evenodd"></path><path d="m9.75003 9.13768c.23943.5003.03173 1.10552-.46392 1.35192l-1.62912.8597c-.49566.2463-1.09156.0404-1.33099-.4599s-.03173-1.10555.46392-1.35187l1.62912-.85971c.49566-.24633 1.09156-.04044 1.33099.45986z" fill="#7c8d99"></path><path d="m10 8c0-1.10457.8954-2 2-2h3c1.6569 0 3 1.34315 3 3v1c0 1.1046-.8954 2-2 2h-4c-1.1046 0-2-.8954-2-2z" fill="#9fb3c0"></path><path clip-rule="evenodd" d="m11.8507 3.53389c-.4997.02746-.8798.4106-.8489.85577.0308.44514.4608.78374.9604.75632l.0092-.00049.0303-.00157c.027-.00137.0673-.00336.1193-.00575.1039-.0048.6517.00093.6517.00093l1.3785-.02395s1.0448.01588 1.4768.05451c.2164.01934.3931.04327.5261.07005.1131.02275.1591.04034.1591.04034.8407.47238 1.3364 1.1415 1.969 2.07148.3071.45151.5537.87024.7234 1.17593.0846.15247.1495.27584.1927.35991.0216.04201.0377.07413.0481.09509l.0113.02287.0023.00484c.1974.40967.7304.60007 1.1904.42444.4601-.1757.6733-.65045.4761-1.0604l-.0008-.00162-.0014-.0028-.0044-.00908-.0156-.03164c-.0133-.02693-.0326-.06533-.0576-.1139-.0499-.0971-.1225-.23511-.216-.40351-.1865-.33604-.4578-.797-.7981-1.29727-.6596-.96959-1.3422-1.92667-2.5695-2.61007-.2296-.12785-.4955-.197-.7095-.24006-.2307-.04644-.4866-.07863-.7446-.10169-.5167-.04619-1.6535-.06257-1.6535-.06257s-1.0706.0119-1.4533.02517c-.1918.00665-.5643-.0051-.6749 0-.0553.00255-.0988.00469-.1288.00622l-.0347.00179z" fill="#9fb3c0" fill-rule="evenodd"></path><circle cx="9.75" cy="4.25" fill="#8a9eac" r=".75"></circle></svg></span>`;
				const spSVG = `<span aria-label="Silver" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path clip-rule="evenodd" d="m2.49372 21c-.3779 0-.61528-.4138-.42875-.7473l9.50623-16.99932c.189-.33784.6686-.33784.8576 0l9.5062 16.99932c.1866.3335-.0508.7473-.4287.7473zm9.50628-5c.6904 0 1.25-.5596 1.25-1.25s-.5596-1.25-1.25-1.25-1.25.5596-1.25 1.25.5596 1.25 1.25 1.25z" fill="#a59e98" fill-rule="evenodd"></path><path clip-rule="evenodd" d="m2.06497 20.2527c-.18653.3335.05085.7473.42875.7473h19.01258c.3779 0 .6153-.4138.4287-.7473l-9.5062-16.99932c-.189-.33784-.6686-.33784-.8576 0zm10.15323-12.30742c-.0954-.17063-.341-.17063-.4364 0l-5.69332 10.18092c-.09319.1666.02727.372.21819.372h11.38663c.191 0 .3114-.2054.2182-.372z" fill="#99938d" fill-rule="evenodd"></path><path d="m12 17.25c1.3807 0 2.5-1.1193 2.5-2.5 0-.1714-.0173-.3388-.0501-.5005.1919.3752.3001.8002.3001 1.2505 0 1.5188-1.2312 2.75-2.75 2.75s-2.75-1.2312-2.75-2.75c0-.4503.10824-.8753.30011-1.2505-.03286.1617-.05011.3291-.05011.5005 0 1.3807 1.1193 2.5 2.5 2.5z" fill="#857d76"></path><circle cx="12" cy="14.75" fill="#a59e98" fill-opacity=".5" r="1.25"></circle><path d="m11.7819 7.94529c.0954-.17064.341-.17064.4364 0l5.6933 10.18091c.0932.1666-.0273.372-.2182.372h-.133l-5.3421-9.55291c-.0954-.17064-.341-.17064-.4364 0l-5.34216 9.55291h-.13298c-.19093 0-.31139-.2054-.2182-.372z" fill="#b5ada7"></path><path d="m11.6724 11.3586c-.2371-.4211.1496-1.88397.5707-2.12106.1389-.07818.7171.84136.9542 1.26246l.5249 1.1414c.2371.4211.0879.9547-.3331 1.1918-.4211.2371-.9547.0879-1.1918-.3332z" fill="#b5ada7"></path><path d="m11.4292 5.62102c-.2371-.42109.1496-1.88394.5707-2.12103.1389-.07818.7172.84137.9542 1.26246l3.0664 5.44615c.2371.4211.0879.9546-.3332 1.1917s-.9547.0879-1.1917-.3332z" fill="#cec6bf"></path></svg></span>`;
				const cpSVG = `<span aria-label="Copper" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path clip-rule="evenodd" d="m6.41421 3c-.26521 0-.51957.10536-.7071.29289l-2.41422 2.41422c-.18753.18753-.29289.44189-.29289.7071v11.17159c0 .2652.10536.5196.29289.7071l2.41422 2.4142c.18753.1875.44189.2929.7071.2929h11.17159c.2652 0 .5196-.1054.7071-.2929l2.4142-2.4142c.1875-.1875.2929-.4419.2929-.7071v-11.17159c0-.26521-.1054-.51957-.2929-.7071l-2.4142-2.41422c-.1875-.18753-.4419-.29289-.7071-.29289zm5.58579 10.5c.8284 0 1.5-.6716 1.5-1.5s-.6716-1.5-1.5-1.5-1.5.6716-1.5 1.5.6716 1.5 1.5 1.5z" fill="#ab6e57" fill-rule="evenodd"></path><path d="m10 9c0-1.10457.8954-2 2-2h4c1.1046 0 2 .89543 2 2v1c0 1.1046-.8954 2-2 2h-1c0-1.6569-1.3431-3-3-3-.7684 0-1.4692.28885-2 .76389z" fill="#c2866f"></path><path d="m17.7071 7.94975-.6568-.65686c-.1876-.18753-.4419-.29289-.7072-.29289h-8.68625c-.26521 0-.51957.10536-.7071.29289l-.65686.65686c-.18753.18753-.29289.44189-.29289.7071v-1c0-.26521.10536-.51957.29289-.7071l.65686-.65686c.18753-.18753.44189-.29289.7071-.29289h8.68625c.2653 0 .5196.10536.7072.29289l.6568.65686c.1875.18753.2929.44189.2929.7071v1c0-.26521-.1054-.51957-.2929-.7071z" fill="#9f6854"></path><path d="m14.9585 12.5c-.238 1.4189-1.472 2.5-2.9585 2.5s-2.72048-1.0811-2.95852-2.5c-.02728.1626-.04148.3296-.04148.5 0 1.6569 1.3431 3 3 3s3-1.3431 3-3c0-.1704-.0142-.3374-.0415-.5z" fill="#9f6854"></path><g fill="#c2866f"><path clip-rule="evenodd" d="m15 12c0 1.6569-1.3431 3-3 3s-3-1.3431-3-3 1.3431-3 3-3 3 1.3431 3 3zm-3 1.5c.8284 0 1.5-.6716 1.5-1.5s-.6716-1.5-1.5-1.5-1.5.6716-1.5 1.5.6716 1.5 1.5 1.5z" fill-rule="evenodd"></path><circle cx="12" cy="12" fill-opacity=".5" r="1.5"></circle><path clip-rule="evenodd" d="m6.29289 6.94975c-.18753.18753-.29289.44189-.29289.7071v8.68625c0 .2653.10536.5196.29289.7072l.65686.6568c.18753.1875.44189.2929.7071.2929h8.68625c.2653 0 .5196-.1054.7072-.2929l.6568-.6568c.1875-.1876.2929-.4419.2929-.7072v-8.68625c0-.26521-.1054-.51957-.2929-.7071l-.6568-.65686c-.1876-.18753-.4419-.29289-.7072-.29289h-8.68625c-.26521 0-.51957.10536-.7071.29289zm.12132-3.94975c-.26521 0-.51957.10536-.7071.29289l-2.41422 2.41422c-.18753.18753-.29289.44189-.29289.7071v11.17159c0 .2652.10536.5196.29289.7071l2.41422 2.4142c.18753.1875.44189.2929.7071.2929h11.17159c.2652 0 .5196-.1054.7071-.2929l2.4142-2.4142c.1875-.1875.2929-.4419.2929-.7071v-11.17159c0-.26521-.1054-.51957-.2929-.7071l-2.4142-2.41422c-.1875-.18753-.4419-.29289-.7071-.29289z" fill-rule="evenodd"></path></g><path clip-rule="evenodd" d="m10.125 4.5c0-.48325.3918-.875.875-.875h6.0858c.4973 0 .9742.19754 1.3258.54917l1.4142 1.41422c.3517.35163.5492.82854.5492 1.32582v3.58579c0 .4832-.3918.875-.875.875s-.875-.3918-.875-.875v-3.58579c0-.03315-.0132-.06494-.0366-.08838l-1.4142-1.41422c-.0235-.02344-.0553-.03661-.0884-.03661h-6.0858c-.4832 0-.875-.39175-.875-.875z" fill="#e6a58c" fill-rule="evenodd"></path><circle cx="8.375" cy="4.47501" fill="#e5a48c" r=".875"></circle></svg></span>`;
				const partyCurrency = window.PARTY_INVENTORY_DATA?.currency ? window.PARTY_INVENTORY_DATA.currency : { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
				const currencyString = `Party Currency: ${partyCurrency.pp != 0 ? `${partyCurrency.pp}${ppSVG} ` : ''}${partyCurrency.gp != 0 ? `${partyCurrency.gp}${gpSVG} ` : ''}${partyCurrency.ep != 0 ? `${partyCurrency.ep}${epSVG} ` : ''}${partyCurrency.sp != 0 ? `${partyCurrency.sp}${spSVG} ` : ''}${partyCurrency.cp != 0 ? `${partyCurrency.cp}${cpSVG} ` : ''}`;
				const currencyHeader = $(`<div class='party-currency ignore-abovevtt-formating' style="margin-bottom: 10px; font-weight: bold;">${currencyString}</div>`);
				partyLootTable.before(currencyHeader);
			}
			

			const addAllButton = $(`<button class="item-add-all-button ignore-abovevtt-formating" title="Add All Items to Party Loot">Add All</button>`);
			partyLootTable.find('>thead>tr>th:last-of-type').append(addAllButton);

			$(target).off('click.addPartyLootItem').on('click.addPartyLootItem', '.item-add-button', function (e) {
				e.preventDefault();
				e.stopPropagation();
				const quantityInput = $(this).closest('tr').find('td.item-quantity-cell>input');
				const takeInput = $(this).closest('tr').find('td>input.item-quantity-take-input');
				const currQuantity = parseInt(quantityInput.val());
				const quantity = parseInt(takeInput.val());
				if (isNaN(quantity) || quantity <= 0) {
					return;
				}
				const newQuantity = currQuantity - quantity;
				quantityInput.val(newQuantity);
				quantityInput.trigger('change');
				if (quantity > newQuantity){
					takeInput.val(newQuantity);
				}
				const costCell = $(this).closest('tr').find('td.item-cost-cell');
				
				if(costCell.length > 0){
					const costData = {};
					const currencies = ['cp', 'sp', 'ep', 'gp', 'pp'];
					const costText = costCell.text().toLowerCase();
					for (const currency of currencies) {
						const currencyExists = costText.match(new RegExp(`([+-]?\\d+)([\\s]+)?${currency}([\\s,]?|$)`, 'i'))
						if (currencyExists) {
							const amount = parseInt(currencyExists[1]);
							costData[currency] = -amount * quantity;
						}
					}
					window.partyInventoryQueue.addToQueue({
						type: 'currency',
						data: costData,
					});
				}
					
				takeInput.attr('max', Math.max(0, newQuantity));
				const currencyMatch = $(this).data('currency');
				if(currencyMatch){
					const currencyData = currencyMatch;	
					for(let i = 1; i<=quantity; i++){
						window.partyInventoryQueue.addToQueue({
							type: 'currency',
							data: currencyData,
						});
					}
					return;
				}
				const customItemMatch = $(this).data('custom-item');
				if(customItemMatch){
					const customItemData = customItemMatch;
					customItemData.quantity = quantity;
					window.partyInventoryQueue.addToQueue({
						type: 'customItem',
						data: customItemData
					});
					return;
				}
				const id = $(this).data('id');
				const name = $(this).closest('tr').find('.item-link-cell a').text();
				
				const itemData = find_items_in_cache_by_id_and_name([{id, name}]);
				if (itemData.length === 0) {
					console.warn("Item not found", [{id, name}]);
					return;
				}

				noisy_log(`[PartyLoot] Adding ${quantity} of item ${name} to queue`);
				
				if (quantity > 10){
	
					let remaining = quantity;
					while(remaining > 0) {
						const batchSize = Math.min(10, remaining);
						window.partyInventoryQueue.addToQueue({
							type: 'items',
							data: [{
								...itemData[0],
								quantity: batchSize
							}]
						});
						noisy_log(`[PartyLoot] Queued batch of ${batchSize} items`);
						remaining -= batchSize;
					}
				} else {
					itemData[0].quantity = quantity;
					window.partyInventoryQueue.addToQueue({
						type: 'items',
						data: itemData
					});
					noisy_log(`[PartyLoot] Queued single batch of ${quantity} items`);
				}
			});
			$(target).off('click.addAllPartyLootItem').on('click.addAllPartyLootItem', '.item-add-all-button', function (e) {
				e.preventDefault();
				e.stopPropagation();
				const table = $(this).closest('table');
				table.find('.item-add-button').each(function(index){
					$(this).click();					
				});
			});
		}

    }
	getCustomCR(statBlock){
		if(statBlock == undefined) return 0;
		
		statBlock.find('style').remove();
		statBlock = statBlock[0].innerHTML;
		statBlock = `<div>${statBlock}</div>`;
		let crText = $(statBlock).find('.custom-challenge-rating.custom-stat').text();
		if(crText == '' || crText == undefined){
			let searchText = statBlock.replaceAll('mon-stat-block-2024', '').replaceAll(/\&nbsp\;/g,' ')

			let statBlockCR = searchText.matchAll(/[\s>]CR[\s]+([0-9]+(\/[0-9])?)/gi).next()
			if(statBlockCR.value != undefined){
			if(statBlockCR.value[1] != undefined)
				crText = statBlockCR.value[1];
			} 
			else{
			statBlockCR = searchText.matchAll(/[\s>](CR[\W]|challenge)[\s\S]*?[\s>]([0-9]+(\/[0-9])?)/gi).next()

				if(statBlockCR.value != undefined){
					if(statBlockCR.value[2] != undefined)
						crText = statBlockCR.value[2];
				}  
			}
		}
		if(crText == '' || crText == undefined) return 0;

		try{
			const cr = eval(crText);
			return cr;
		}catch(e){
			console.warn(`Could not parse CR from custom stat block, defaulting to 0. CR text was ${crText}`);
			return 0;
		}
	}


	note_visibility(id,visibility){
		this.notes[id].player=visibility;

		window.MB.sendMessage("custom/myVTT/note", {
			note: this.notes[id],
			id: id
		})

		this.persist();
	}
	
	close_all_notes(){
		$("textarea[data-note-id]").each(function(){
			let taid=$(this).attr('id')
			tinyMCE.get(taid)?.execCommand('mceSave');
			$(this).closest(".note")?.dialog("close");
		});
	}
	update_party_available_currency(){
		const partyLootTable = $('.note-text .party-item-table');
		if (partyLootTable.length > 0) {
			if (partyLootTable.hasClass('shop')) {
				const ppSVG = `<span aria-label="Platinum" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path d="m9.95662 3.30735c.16878-.19532.41258-.30735.66898-.30735h2.7488c.2564 0 .5002.11203.669.30735l5.7367 6.63816c.1418.16409.2199.37469.2199.59269v2.9236c0 .218-.0781.4286-.2199.5927l-5.7367 6.6382c-.1688.1953-.4126.3073-.669.3073h-2.7488c-.2564 0-.5002-.112-.66899-.3073l-5.73668-6.6382c-.14178-.1641-.21993-.3747-.21993-.5927v-2.9236c0-.218.07815-.4286.21993-.59269z" fill="#b5b5b5"></path><path d="m10.8356 18.1585-5.08818-5.8151c-.1595-.1823-.24742-.4162-.24742-.6585v1c0 .2423.08792.4762.24742.6585l5.08818 5.8151c.1899.217.4642.3415.7526.3415h.8236c.2884 0 .5627-.1245.7526-.3415l5.0882-5.8151c.1595-.1823.2474-.4162.2474-.6585v-1c0 .2423-.0879.4762-.2474.6585l-5.0882 5.8151c-.1899.217-.4642.3415-.7526.3415h-.8236c-.2884 0-.5627-.1245-.7526-.3415z" fill="#a3a3a3"></path><path clip-rule="evenodd" d="m11.5882 4.5c-.2884 0-.5627.12448-.7526.34149l-5.08818 5.81511c-.1595.1823-.24742.4163-.24742.6585v1.3698c0 .2422.08792.4762.24742.6585l5.08818 5.8151c.1899.217.4642.3415.7526.3415h.8236c.2884 0 .5627-.1245.7526-.3415l5.0882-5.8151c.1595-.1823.2474-.4163.2474-.6585v-1.3698c0-.2423-.0879-.4762-.2474-.6585l-5.0882-5.8151c-.1899-.21702-.4642-.3415-.7526-.3415zm-1.1344-2.5c-.2884 0-.56272.12448-.75261.34149l-6.45377 7.37574c-.1595.18229-.24742.41627-.24742.65847v3.2486c0 .2422.08792.4762.24742.6585l6.45377 7.3757c.18989.217.46421.3415.75261.3415h3.0924c.2884 0 .5627-.1245.7526-.3415l6.4538-7.3757c.1595-.1823.2474-.4163.2474-.6585v-3.2486c0-.2422-.0879-.47618-.2474-.65847l-6.4538-7.37573c-.1899-.21702-.4642-.3415-.7526-.3415z" fill="#949494" fill-rule="evenodd"></path><path d="m10.2929 9.12132c-.39053-.39052-.39053-1.02369 0-1.41421l1.2463-1.41422c.3905-.39052 1.0237-.39052 1.4142 0l3.6679 4.29291c.3905.3905.3905 1.0237 0 1.4142l-1.4142 1.4142c-.3905.3905-1.0237.3905-1.4142 0z" fill="#dcdcdc"></path><path d="m8.34764 10.2442c.42128-.36072 1.05967-.31674 1.42589.0983l1.25207 1.3511c.3662.415.3216 1.0439-.0997 1.4046-.4213.3608-1.05969.3168-1.4259-.0982l-1.25207-1.3511c-.36621-.415-.32157-1.0439.09971-1.4047z" fill="#ccc"></path><path d="m11.9999 2.47315c.3413-.26295 1.5-.37315 2 .02685l4 4.5c.3662.37344.3216.93932-.0997 1.26394s-1.0597.28505-1.4259-.08838c0 0-2.74-3.30604-3.5744-3.98415-.3682-.29925-.7065-.1553-.9997-.45432-.2932-.29901-.2416-1.00098.0997-1.26394z" fill="#ccc"></path><circle cx="18.6001" cy="9.25" fill="#b5b5b5" r="1"></circle></svg></span>`;
				const gpSVG = `<span aria-label="Gold" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path d="m4 4.5c0-.27615.22385-.5.5-.5h15c.2761 0 .5.22385.5.5v1c0 .27615-.2239.5-.5.5 0 0-2 2.32653-2 6 0 3.6735 2 6 2 6 .2761 0 .5.2239.5.5v1c0 .2761-.2239.5-.5.5h-15c-.27615 0-.5-.2239-.5-.5v-1c0-.2761.22385-.5.5-.5 0 0 2-1.8673 2-6 0-4.13265-2-6-2-6-.27615 0-.5-.22385-.5-.5z" fill="#dd970e"></path><path d="m9.99993 12c0-.6216-.03345-1.2128-.09414-1.7735l4.11311 1.0283c-.002.04-.0039.0802-.0056.1205l-4.07254 2.0363c.03844-.4517.05917-.9222.05917-1.4116z" fill="#eca825"></path><path d="m9.79321 14.6034 4.21509-2.1076c.0516 1.5192.3351 2.8657.7046 4.0042h-5.36158c.17845-.5819.33016-1.214.44189-1.8966z" fill="#eca825"></path><path d="m14.0189 11.2548-4.11311-1.0283c-.10897-1.00676-.30575-1.91549-.55447-2.7265h5.36158c-.3492 1.07581-.6215 2.3373-.694 3.7548z" fill="#ffb72c"></path><path d="m6.26343 5.5h11.54557c-.1777.29323-.3708.64106-.5624 1.0399-.0702.14609-.1404.29953-.2097.4601h-9.99142c-.10248-.24281-.20889-.47037-.31689-.68278-.15543-.30571-.31301-.57786-.46516-.81722z" fill="#eca825"></path><path clip-rule="evenodd" d="m17.8089 5.5h-11.54556c.15215.23936.30973.51151.46516.81722.66607 1.31004 1.2715 3.19617 1.2715 5.68278 0 2.4866-.60543 4.3727-1.2715 5.6828-.15543.3057-.31301.5778-.46516.8172h11.54556c-.1777-.2932-.3708-.6411-.5624-1.0399-.6216-1.2941-1.2465-3.1649-1.2465-5.4601 0-2.29517.6249-4.166 1.2465-5.4601.1916-.39884.3847-.74667.5624-1.0399zm2.6911 12.5s-2-2.3265-2-6c0-3.67347 2-6 2-6 .2761 0 .5-.22385.5-.5v-2c0-.27615-.2239-.5-.5-.5h-17c-.27615 0-.5.22385-.5.5v2c0 .27615.22385.5.5.5 0 0 2 1.86735 2 6 0 4.1327-2 6-2 6-.27615 0-.5.2239-.5.5v2c0 .2761.22385.5.5.5h17c.2761 0 .5-.2239.5-.5v-2c0-.2761-.2239-.5-.5-.5z" fill="#c78727" fill-rule="evenodd"></path><path d="m8 4.25c0-.41421.33579-.75.75-.75h11c.4142 0 .75.33579.75.75s-.3358.75-.75.75h-11c-.41421 0-.75-.33579-.75-.75z" fill="#ffb72c"></path><circle cx="6.75" cy="4.25" fill="#eca825" r=".75"></circle></svg></span>`;
				const epSVG = `<span aria-label="Electrum" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path clip-rule="evenodd" d="m7.32745 3c-.42911 0-.84556.13554-1.16546.42156-1.20722 1.07938-4.16199 4.17139-4.16199 8.57844 0 4.407 2.95477 7.4991 4.16199 8.5784.3199.2861.73635.4216 1.16547.4216h9.34504c.4292 0 .8456-.1355 1.1655-.4216 1.2072-1.0793 4.162-4.1714 4.162-8.5784 0-4.40704-2.9548-7.49906-4.162-8.57844-.3199-.28602-.7363-.42156-1.1655-.42156zm4.67255 14.25c.6904 0 1.25-.5596 1.25-1.25s-.5596-1.25-1.25-1.25-1.25.5596-1.25 1.25.5596 1.25 1.25 1.25z" fill="#8a9eac" fill-rule="evenodd"></path><path d="m7.03711 16.9284c.34586.3796.84504.5716 1.35854.5716h7.20875c.5134 0 1.0126-.192 1.3585-.5716 1.0485-1.1506 2.3552-3.0498 2.5198-5.4284.0114.1644.0173.3311.0173.5 0 2.6125-1.4162 4.6983-2.5371 5.9284-.3459.3796-.845.5716-1.3585.5716h-7.20875c-.5135 0-1.01268-.192-1.35854-.5716-1.12095-1.2301-2.53711-3.3159-2.53711-5.9284 0-.1689.00592-.3356.01729-.5.16458 2.3786 1.47133 4.2778 2.51982 5.4284z" fill="#6d7f8c"></path><path d="m14.7246 16.375c-.1829 1.3414-1.333 2.375-2.7246 2.375s-2.54175-1.0336-2.72465-2.375c-.01671.1226-.02535.2478-.02535.375 0 1.5188 1.2312 2.75 2.75 2.75s2.75-1.2312 2.75-2.75c0-.1272-.0086-.2524-.0254-.375z" fill="#6d7f8c"></path><path clip-rule="evenodd" d="m14.75 16c0 1.5188-1.2312 2.75-2.75 2.75s-2.75-1.2312-2.75-2.75 1.2312-2.75 2.75-2.75 2.75 1.2312 2.75 2.75zm-2.75 1.25c.6904 0 1.25-.5596 1.25-1.25s-.5596-1.25-1.25-1.25-1.25.5596-1.25 1.25.5596 1.25 1.25 1.25z" fill="#7c8d99" fill-rule="evenodd"></path><circle cx="12" cy="16" fill="#8697a3" fill-opacity=".5" r="1.25"></circle><path clip-rule="evenodd" d="m8.39565 5.5c-.5135 0-1.01268.19203-1.35854.57159-1.12095 1.23016-2.53711 3.31587-2.53711 5.92841 0 2.6125 1.41616 4.6983 2.53711 5.9284.34586.3796.84504.5716 1.35854.5716h7.20875c.5135 0 1.0126-.192 1.3585-.5716 1.1209-1.2301 2.5371-3.3159 2.5371-5.9284 0-2.61254-1.4162-4.69825-2.5371-5.92841-.3459-.37956-.8451-.57159-1.3585-.57159zm-1.0682-2.5c-.42911 0-.84556.13554-1.16546.42156-1.20722 1.07938-4.16199 4.17139-4.16199 8.57844 0 4.407 2.95477 7.4991 4.16199 8.5784.3199.2861.73635.4216 1.16547.4216h9.34504c.4292 0 .8456-.1355 1.1655-.4216 1.2072-1.0793 4.162-4.1714 4.162-8.5784 0-4.40704-2.9548-7.49906-4.162-8.57844-.3199-.28602-.7363-.42156-1.1655-.42156z" fill="#7c8d99" fill-rule="evenodd"></path><path d="m9.75003 9.13768c.23943.5003.03173 1.10552-.46392 1.35192l-1.62912.8597c-.49566.2463-1.09156.0404-1.33099-.4599s-.03173-1.10555.46392-1.35187l1.62912-.85971c.49566-.24633 1.09156-.04044 1.33099.45986z" fill="#7c8d99"></path><path d="m10 8c0-1.10457.8954-2 2-2h3c1.6569 0 3 1.34315 3 3v1c0 1.1046-.8954 2-2 2h-4c-1.1046 0-2-.8954-2-2z" fill="#9fb3c0"></path><path clip-rule="evenodd" d="m11.8507 3.53389c-.4997.02746-.8798.4106-.8489.85577.0308.44514.4608.78374.9604.75632l.0092-.00049.0303-.00157c.027-.00137.0673-.00336.1193-.00575.1039-.0048.6517.00093.6517.00093l1.3785-.02395s1.0448.01588 1.4768.05451c.2164.01934.3931.04327.5261.07005.1131.02275.1591.04034.1591.04034.8407.47238 1.3364 1.1415 1.969 2.07148.3071.45151.5537.87024.7234 1.17593.0846.15247.1495.27584.1927.35991.0216.04201.0377.07413.0481.09509l.0113.02287.0023.00484c.1974.40967.7304.60007 1.1904.42444.4601-.1757.6733-.65045.4761-1.0604l-.0008-.00162-.0014-.0028-.0044-.00908-.0156-.03164c-.0133-.02693-.0326-.06533-.0576-.1139-.0499-.0971-.1225-.23511-.216-.40351-.1865-.33604-.4578-.797-.7981-1.29727-.6596-.96959-1.3422-1.92667-2.5695-2.61007-.2296-.12785-.4955-.197-.7095-.24006-.2307-.04644-.4866-.07863-.7446-.10169-.5167-.04619-1.6535-.06257-1.6535-.06257s-1.0706.0119-1.4533.02517c-.1918.00665-.5643-.0051-.6749 0-.0553.00255-.0988.00469-.1288.00622l-.0347.00179z" fill="#9fb3c0" fill-rule="evenodd"></path><circle cx="9.75" cy="4.25" fill="#8a9eac" r=".75"></circle></svg></span>`;
				const spSVG = `<span aria-label="Silver" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path clip-rule="evenodd" d="m2.49372 21c-.3779 0-.61528-.4138-.42875-.7473l9.50623-16.99932c.189-.33784.6686-.33784.8576 0l9.5062 16.99932c.1866.3335-.0508.7473-.4287.7473zm9.50628-5c.6904 0 1.25-.5596 1.25-1.25s-.5596-1.25-1.25-1.25-1.25.5596-1.25 1.25.5596 1.25 1.25 1.25z" fill="#a59e98" fill-rule="evenodd"></path><path clip-rule="evenodd" d="m2.06497 20.2527c-.18653.3335.05085.7473.42875.7473h19.01258c.3779 0 .6153-.4138.4287-.7473l-9.5062-16.99932c-.189-.33784-.6686-.33784-.8576 0zm10.15323-12.30742c-.0954-.17063-.341-.17063-.4364 0l-5.69332 10.18092c-.09319.1666.02727.372.21819.372h11.38663c.191 0 .3114-.2054.2182-.372z" fill="#99938d" fill-rule="evenodd"></path><path d="m12 17.25c1.3807 0 2.5-1.1193 2.5-2.5 0-.1714-.0173-.3388-.0501-.5005.1919.3752.3001.8002.3001 1.2505 0 1.5188-1.2312 2.75-2.75 2.75s-2.75-1.2312-2.75-2.75c0-.4503.10824-.8753.30011-1.2505-.03286.1617-.05011.3291-.05011.5005 0 1.3807 1.1193 2.5 2.5 2.5z" fill="#857d76"></path><circle cx="12" cy="14.75" fill="#a59e98" fill-opacity=".5" r="1.25"></circle><path d="m11.7819 7.94529c.0954-.17064.341-.17064.4364 0l5.6933 10.18091c.0932.1666-.0273.372-.2182.372h-.133l-5.3421-9.55291c-.0954-.17064-.341-.17064-.4364 0l-5.34216 9.55291h-.13298c-.19093 0-.31139-.2054-.2182-.372z" fill="#b5ada7"></path><path d="m11.6724 11.3586c-.2371-.4211.1496-1.88397.5707-2.12106.1389-.07818.7171.84136.9542 1.26246l.5249 1.1414c.2371.4211.0879.9547-.3331 1.1918-.4211.2371-.9547.0879-1.1918-.3332z" fill="#b5ada7"></path><path d="m11.4292 5.62102c-.2371-.42109.1496-1.88394.5707-2.12103.1389-.07818.7172.84137.9542 1.26246l3.0664 5.44615c.2371.4211.0879.9546-.3332 1.1917s-.9547.0879-1.1917-.3332z" fill="#cec6bf"></path></svg></span>`;
				const cpSVG = `<span aria-label="Copper" class="ct-currency-button__currency-item-preview"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" class="ddbc-svg  ddbc-ability-icon"><path clip-rule="evenodd" d="m6.41421 3c-.26521 0-.51957.10536-.7071.29289l-2.41422 2.41422c-.18753.18753-.29289.44189-.29289.7071v11.17159c0 .2652.10536.5196.29289.7071l2.41422 2.4142c.18753.1875.44189.2929.7071.2929h11.17159c.2652 0 .5196-.1054.7071-.2929l2.4142-2.4142c.1875-.1875.2929-.4419.2929-.7071v-11.17159c0-.26521-.1054-.51957-.2929-.7071l-2.4142-2.41422c-.1875-.18753-.4419-.29289-.7071-.29289zm5.58579 10.5c.8284 0 1.5-.6716 1.5-1.5s-.6716-1.5-1.5-1.5-1.5.6716-1.5 1.5.6716 1.5 1.5 1.5z" fill="#ab6e57" fill-rule="evenodd"></path><path d="m10 9c0-1.10457.8954-2 2-2h4c1.1046 0 2 .89543 2 2v1c0 1.1046-.8954 2-2 2h-1c0-1.6569-1.3431-3-3-3-.7684 0-1.4692.28885-2 .76389z" fill="#c2866f"></path><path d="m17.7071 7.94975-.6568-.65686c-.1876-.18753-.4419-.29289-.7072-.29289h-8.68625c-.26521 0-.51957.10536-.7071.29289l-.65686.65686c-.18753.18753-.29289.44189-.29289.7071v-1c0-.26521.10536-.51957.29289-.7071l.65686-.65686c.18753-.18753.44189-.29289.7071-.29289h8.68625c.2653 0 .5196.10536.7072.29289l.6568.65686c.1875.18753.2929.44189.2929.7071v1c0-.26521-.1054-.51957-.2929-.7071z" fill="#9f6854"></path><path d="m14.9585 12.5c-.238 1.4189-1.472 2.5-2.9585 2.5s-2.72048-1.0811-2.95852-2.5c-.02728.1626-.04148.3296-.04148.5 0 1.6569 1.3431 3 3 3s3-1.3431 3-3c0-.1704-.0142-.3374-.0415-.5z" fill="#9f6854"></path><g fill="#c2866f"><path clip-rule="evenodd" d="m15 12c0 1.6569-1.3431 3-3 3s-3-1.3431-3-3 1.3431-3 3-3 3 1.3431 3 3zm-3 1.5c.8284 0 1.5-.6716 1.5-1.5s-.6716-1.5-1.5-1.5-1.5.6716-1.5 1.5.6716 1.5 1.5 1.5z" fill-rule="evenodd"></path><circle cx="12" cy="12" fill-opacity=".5" r="1.5"></circle><path clip-rule="evenodd" d="m6.29289 6.94975c-.18753.18753-.29289.44189-.29289.7071v8.68625c0 .2653.10536.5196.29289.7072l.65686.6568c.18753.1875.44189.2929.7071.2929h8.68625c.2653 0 .5196-.1054.7072-.2929l.6568-.6568c.1875-.1876.2929-.4419.2929-.7072v-8.68625c0-.26521-.1054-.51957-.2929-.7071l-.6568-.65686c-.1876-.18753-.4419-.29289-.7072-.29289h-8.68625c-.26521 0-.51957.10536-.7071.29289zm.12132-3.94975c-.26521 0-.51957.10536-.7071.29289l-2.41422 2.41422c-.18753.18753-.29289.44189-.29289.7071v11.17159c0 .2652.10536.5196.29289.7071l2.41422 2.4142c.18753.1875.44189.2929.7071.2929h11.17159c.2652 0 .5196-.1054.7071-.2929l2.4142-2.4142c.1875-.1875.2929-.4419.2929-.7071v-11.17159c0-.26521-.1054-.51957-.2929-.7071l-2.4142-2.41422c-.1875-.18753-.4419-.29289-.7071-.29289z" fill-rule="evenodd"></path></g><path clip-rule="evenodd" d="m10.125 4.5c0-.48325.3918-.875.875-.875h6.0858c.4973 0 .9742.19754 1.3258.54917l1.4142 1.41422c.3517.35163.5492.82854.5492 1.32582v3.58579c0 .4832-.3918.875-.875.875s-.875-.3918-.875-.875v-3.58579c0-.03315-.0132-.06494-.0366-.08838l-1.4142-1.41422c-.0235-.02344-.0553-.03661-.0884-.03661h-6.0858c-.4832 0-.875-.39175-.875-.875z" fill="#e6a58c" fill-rule="evenodd"></path><circle cx="8.375" cy="4.47501" fill="#e5a48c" r=".875"></circle></svg></span>`;
				const partyCurrency = window.PARTY_INVENTORY_DATA?.currency ? window.PARTY_INVENTORY_DATA.currency : { cp: 0, sp: 0, ep: 0, gp: 0, pp: 0 };
				const currencyString = `Party Currency: ${partyCurrency.pp != 0 ? `${partyCurrency.pp}${ppSVG} ` : ''}${partyCurrency.gp != 0 ? `${partyCurrency.gp}${gpSVG} ` : ''}${partyCurrency.ep != 0 ? `${partyCurrency.ep}${epSVG} ` : ''}${partyCurrency.sp != 0 ? `${partyCurrency.sp}${spSVG} ` : ''}${partyCurrency.cp != 0 ? `${partyCurrency.cp}${cpSVG} ` : ''}`;
				if($('.party-currency').length) {
					$('.party-currency').remove();
				}
				const currencyHeader = $(`<div class='party-currency' style="margin-bottom: 10px; font-weight: bold;">${currencyString}</div>`);
				partyLootTable.before(currencyHeader);
			}
		}
	}
	content_styles() {
		return `
			:root {
				 --theme-page-fg-color: #242527;
			}
			/* END - Default text color */
			*{
				 font-family: Roboto, Helvetica, sans-serif;
			}
			body .tooltip-hover, body .tooltip-hover:hover, body .tooltip-hover:focus, body .tooltip-hover:active, body .tooltip-hover:visited{
				color: var(--compendium-action-tooltip,var(--compendium-default-tooltip,#11884c))!important;
				text-decoration: none;
			}
			body .tooltip-hover, body .tooltip-hover:hover, body .tooltip-hover:focus, body .tooltip-hover:active, body .tooltip-hover:visited{
				color: var(--compendium-action-tooltip,var(--compendium-default-tooltip,#11884c)) !important
			}
			body .tooltip-hover.action-tooltip {
				color: var(--compendium-action-tooltip,var(--compendium-default-tooltip,#11884c)) !important
			}

			body .tooltip-hover.condition-tooltip {
				color: var(--compendium-condition-tooltip,var(--compendium-default-tooltip,#5a8100)) !important
			}

			body .tooltip-hover.item-tooltip {
				color: var(--compendium-item-tooltip,#774521) !important
			}

			body .tooltip-hover.lore-tooltip {
				color: var(--compendium-lore-tooltip,#a83e3e) !important
			}

			body .tooltip-hover.monster-tooltip {
				color: var(--compendium-monster-tooltip,#bc0f0f) !important
			}

			body .tooltip-hover.magic-item-tooltip {
				color: var(--compendium-magic-item-tooltip,#0f5cbc) !important
			}

			body .tooltip-hover.rule-tooltip {
				color: var(--compendium-rule-tooltip,#9b740b) !important
			}

			body .tooltip-hover.sense-tooltip {
				color: var(--compendium-sense-tooltip,var(--compendium-default-tooltip,#a41b96)) !important
			}

			body .tooltip-hover.spell-tooltip {
				color: var(--compendium-spell-tooltip,#704cd9) !important
			}

			body .tooltip-hover.skill-tooltip {
				color: var(--compendium-skill-tooltip,var(--compendium-default-tooltip,#11884c)) !important
			}

			body .tooltip-hover.weapon-properties-tooltip {
				color: var(--compendium-wprop-tooltip,var(--compendium-default-tooltip,#11884c)) !important
			}

			body .tooltip-hover.vehicle-tooltip {
				color: var(--compendium-vehicle-tooltip,#1b9af0) !important
			}
			.abovevtt-mon-stat-block__separator{
				 max-width: 100%;
				 min-height: 30px;
				 margin: 0px;
				 background: url('https://media-waterdeep.cursecdn.com/file-attachments/0/579/stat-block-header-bar.svg') center center no-repeat 
			}
			.dm-eyes-only{
				 border: 1px solid var(--border-color, #000);
				 border-radius: 5px;
				 background: var(--background-color, #f5f5f5);
				 padding: 0px 5px;
				 margin: 9px 10px;
				 display: ${window.DM ? 'block' : 'none'};
				 position: relative;
			}
			.dm-eyes-only:before {
				 display:block;
				 position:absolute;
				 content:'DM Eyes Only';
				 top: -10px;
				 right: 2px;
				 float:right;
				 border:1px var(--border-color, #000); solid;
				 border-radius:5px;
				 background: var(--background-color, #f5f5f5);
				 font-weight: bold;
				 font-size:10px;
				 padding:0px 4px;
			}
			.Basic-Text-Frame {
				 clear: both;
				 border: 1px solid #d4d0ce;
				 background: var(--background-color, white);
				 padding: 15px 
			}
			@media(min-width: 768px) {
				 .Basic-Text-Frame {
					 -webkit-column-count:2;
					 column-count: 2 
				}
			}
			.one-column-stat {
				 -webkit-column-count:1;
				 column-count: 1;
			}
			.Basic-Text-Frame-2 {
				 border: 1px solid #d4d0ce;
				 background: var(--background-color, white);
				 padding: 15px 
			}
			.ignore-abovevtt-formating{
				 border: 2px dotted #b100ff;
			}
			.dmScreenChunk{
				border: 2px dotted #880000;	
			}
			.ignore-abovevtt-formating.no-border{
				border: none;
			}
			.note-tracker{
				 border: 1px dotted #bb5600;
			}
			.journal-site-embed{
			    border: 1px dotted #5656bb;
			}
			.journal-ddb-section-embed{
			    border: 1px dashed #ff0000;
			}
			@media(min-width: 768px) {
				 .Basic-Text-Frame-2 {
					 float:right;
					 margin: 30px 0 15px 20px;
					 width: 410px 
				}
			}
			.Basic-Text-Frame-2 .compendium-image-center {
				 margin-bottom: 20px;
				 display: block 
			}
			.Basic-Text-Frame-3 {
				 border: 1px solid #d4d0ce;
				 background: var(--background-color, white);
				 padding: 15px 
			}
			@media(min-width: 768px) {
				 .Basic-Text-Frame-3 {
					 float:left;
					 margin: 30px 20px 15px 0;
					 width: 410px 
				}
			}
			.Basic-Text-Frame-3 .compendium-image-center {
				 margin-bottom: 20px;
				 display: block 
			}
			.Basic-Text-Frame,.Basic-Text-Frame-2,.Basic-Text-Frame-3 {
				 position: relative;
				 box-shadow: 0 0 5px #979AA4 
			}
			.Basic-Text-Frame::before,.Basic-Text-Frame::after,.Basic-Text-Frame-2::before,.Basic-Text-Frame-2::after,.Basic-Text-Frame-3::before,.Basic-Text-Frame-3::after {
				 content: '';
				 background-image: url("../images/MMStatBar_lrg.jpg");
				 background-size: 100% 100%;
				 background-position: center;
				 height: 4px;
				 display: inline-block;
				 position: absolute 
			}
			.Basic-Text-Frame::before,.Basic-Text-Frame-2::before,.Basic-Text-Frame-3::before {
				 left: -3px;
				 top: -3px;
				 right: -3px 
			}
			.Basic-Text-Frame::after,.Basic-Text-Frame-2::after,.Basic-Text-Frame-3::after {
				 left: -3px;
				 bottom: -3px;
				 right: -3px 
			}
			.Stat-Block-Styles_Stat-Block-Title {
				 font-size: 18px!important;
				 font-family: "Roboto Condensed",Roboto,Helvetica,sans-serif;
				 text-transform: uppercase;
				 font-weight: bold;
				 line-height: 1.4!important;
				 margin-bottom: 0!important;
				 display: inline;
				 margin-right: 8px 
			}
			.Stat-Block-Styles_Stat-Block-Metadata {
				 font-style: italic;
				 font-size: 14px!important;
				 line-height: 1.4!important;
				 margin-bottom: 8px!important 
			}
			.Stat-Block-Styles_Stat-Block-Metadata::after {
				 content: "";
				 display: block;
				 border-bottom: 2px solid #bc0f0f;
				 padding-top: 5px 
			}
			.Stat-Block-Styles_Stat-Block-Bar-Object-Space,.Stat-Block-Styles_Stat-Block-Bar-Object-Space-Last {
				 display: none 
			}
			.Stat-Block-Styles_Stat-Block-Data,.Stat-Block-Styles_Stat-Block-Data-Last,.Stat-Block-Styles_Stat-Block-Body,.Stat-Block-Styles_Stat-Block-Hanging,.Stat-Block-Styles_Stat-Block-Hanging-Last,.Stat-Block-Styles_Stat-Block-Body-Last--apply-before-heading- {
				 font-size: 14px!important;
				 line-height: 1.4!important;
				 margin-bottom: 10px!important 
			}
			.Stat-Block-Styles_Stat-Block-Heading,.Stat-Block-Styles_Stat-Block-Heading--after-last-bar- {
				 font-size: 16px!important;
				 font-weight: bold;
				 font-family: "Roboto Condensed",Roboto,Helvetica,sans-serif 
			}
			.Stat-Block-Styles_Stat-Block-Heading::after,.Stat-Block-Styles_Stat-Block-Heading--after-last-bar-::after {
				 content: "";
				 display: block;
				 border-bottom: 1px solid #bc0f0f;
				 padding-top: 2px 
			}
			.Stat-Block-Styles_Stat-Block-Data-Last {
				 border-bottom: 2px solid #bc0f0f;
				 padding-bottom: 10px 
			}
			.stat-block-ability-scores {
				 display: -webkit-flex;
				 display: -ms-flexbox;
				 display: flex;
				 -webkit-flex-wrap: wrap;
				 -ms-flex-wrap: wrap;
				 flex-wrap: wrap;
				 border-top: 2px solid #bc0f0f;
				 border-bottom: 2px solid #bc0f0f;
				 margin: 10px 0 
			}
			.stat-block-ability-scores-stat {
				 width: 33.33333%;
				 padding: 10px 5px;
				 text-align: center 
			}
			/* START - New quote box implementation */
			.text--quote-box {
				 display: block !important;
				 background-color: var(--compendium-quote-box-color, #FAF8EC) !important;
				/*Fallback: if the variable isn't declared, it'll default to pale yellow*/
				 padding: 20px 25px 15px 25px !important;
				 position: relative !important;
				 width: auto !important;
				 display: flex !important;
				 flex-direction: column !important;
				 overflow: visible !important;
				 border-radius: 0 !important;
				 border-left: 1px solid !important;
				 border-right: 1px solid !important;
				 border-color: var(--compendium-quote-box-border, #620000) !important;
				/*Fallback: if the variable isn't declared, it'll default to dark red*/
				 border-top: 0;
				 border-bottom: 0;
				 color: var(--theme-page-fg-color, #242527) !important;
				 margin: 40px 20px !important;
				 line-height: 1.6 !important;
				 font-size: 14px !important;
			}
			.text--quote-box::before {
				 top: -4px !important;
			}
			.text--quote-box::before, .text--quote-box::after {
				 content: '';
				 border-radius: 50%;
				 background-position: left !important;
				 background-size: contain !important;
				 background-repeat: no-repeat !important;
				 height: 8px !important;
				 width: 8px !important;
				 left: -4px !important;
				 position: absolute !important;
				 background-color: var(--compendium-quote-box-corner, #620000);
			}
			.text--quote-box::after {
				 bottom: -4px !important;
			}
			.text--quote-box p:first-of-type::before {
				 top: -4px !important;
			}
			.text--quote-box p:first-of-type::before, .text--quote-box p:last-of-type::after {
				 content: '';
				 border-radius: 50%;
				 background-position: right !important;
				 background-size: contain !important;
				 background-repeat: no-repeat !important;
				 height: 8px !important;
				 width: 8px !important;
				 right: -4px !important;
				 position: absolute !important;
				 background-color: var(--compendium-quote-box-corner, #620000);
			}
			.text--quote-box p:last-of-type::after {
				 bottom: -4px !important;
			}
			.text--quote-box p:last-of-type {
				 margin-bottom: 5px !important;
			}
			/* END - New quote box implementation */
			/* START - New rules sidebar implementation */
			.text--rules-sidebar {
				 display: block !important;
				 background-color: var(--background-color, var(--compendium-rules-sidebar-color, #DAE4C1)) !important;
				/*Fallback: if the variable isn't declared, it'll default to pale-green*/
				 position: relative !important;
				 width: auto !important;
				 display: flex !important;
				 flex-direction: column !important;
				 overflow: visible !important;
				 margin: 30px 5px !important;
				 line-height: 1.6 !important;
				 font-size: 14px !important;
				 padding: 25px 28px 15px 30px !important;
				 border-radius: 0 !important;
				 border-top: 3px solid #231f20 !important;
				 border-bottom: 3px solid #231f20 !important;
				 border-left: 1.5px solid #b3b3b3 !important;
				 border-right: 1.5px solid #b3b3b3 !important;
				 color: var(--theme-page-fg-color, #242527) !important;
				 filter: drop-shadow(0px 5px 8px #ccc);
			}
			.text--rules-sidebar p:first-of-type {
				 text-transform: uppercase;
				 font-weight: bold;
				 font-size: 16px;
			}
			.text--rules-sidebar .action-tooltip, .text--rules-sidebar .condition-tooltip, .text--rules-sidebar .item-tooltip, .text--rules-sidebar .rule-tooltip, .text--rules-sidebar .sense-tooltip, .text--rules-sidebar .skill-tooltip, .text--rules-sidebar .weapon-properties-tooltip, .text--rules-sidebar .action-tooltip {
				 color: #129b54 !important;
			}
			.text--rules-sidebar::before {
				 top: -13px !important;
				 right: 0.1px !important;
				 left: 0.1px !important;
			}
			.text--rules-sidebar::before {
				 content: '';
				 background-image: url("https://media.dndbeyond.com/compendium-images/components/--right-rules.svg"),url("https://media.dndbeyond.com/compendium-images/components/--left-rules.svg") !important;
				 background-position: left, right !important;
				 background-size: contain !important;
				 background-repeat: no-repeat !important;
				 height: 11px !important;
				 position: absolute !important;
				 z-index: -1;
			}
			.text--rules-sidebar::after {
				 bottom: -13px !important;
				 right: -0.1px !important;
				 left: 0.1px !important;
			}
			.text--rules-sidebar::after {
				 content: '';
				 background-image: url("https://media.dndbeyond.com/compendium-images/components/--right-rules.svg"),url("https://media.dndbeyond.com/compendium-images/components/--left-rules.svg") !important;
				 background-position: left, right !important;
				 background-size: contain !important;
				 background-repeat: no-repeat !important;
				 height: 11px !important;
				 position: absolute !important;
				 z-index: -1;
				 transform: scaleY(-1);
			}
			/* END - New rules sidebar implementation */
			/* START - CSS header variables */
			h1::after {
				 background-color: var(--h1-underline, var(--header-underline, #47D18C));
			}
			h2::after {
				 background-color: var(--h2-underline, var(--header-underline, #47D18C));
			}
			h3::after {
				 background-color: var(--h3-underline, var(--header-underline, #47D18C));
			}
			/* END - CSS header variables */
			/* START - Underlines compendium links */
			a:not(.ddb-lightbox-outer, h3 > a):hover, a:not(.ddb-lightbox-outer, h3 > a):focus {
				 text-decoration: underline;
			}
			/* END - Underlines Compendium links */
			/** TEMP new .text--quote-box type for compendium content - needs to be added to compiled **/
			.text--quote-box.compendium-indented-callout-.text--quote-box {
				 background: transparent !important;
				 font-size: 16px !important;
				 border-left: 4px solid #e0dcdc !important;
				 border-right: none !important;
				 padding: 10px 20px !important;
				 margin: 30px 0 !important;
			}
			.text--quote-box.compendium-indented-callout-.text--quote-box::before {
				 content: none !important;
			}
			.text--quote-box.compendium-indented-callout-.text--quote-box::after {
				 content: none !important;
			}
			/** END TEMP new .text--quote-box type **/
			h6 {
				 font-size: 14px !important;
				 font-weight: bold !important;
			}
			h1 {
				 font-size: 32px!important;
				 font-weight: 400!important 
			}
			h2 {
				 font-size: 26px!important;
				 font-weight: 400!important;
				 clear: both 
			}
			h3 {
				 font-size: 22px!important;
				 font-weight: 400!important;
				 clear: both 
			}
			h4 {
				 font-size: 18px!important;
				 font-weight: 700!important 
			}
			h5 {
				 font-size: 16px!important;
				 font-weight: 700!important 
			}
			.rules-text a {
				 color: #129b54!important;
				 transition: .3s 
			}
			.rules-text p:first-child {
				 font-size: 16px 
			}
			.stat-block-background {
				 background-repeat: no-repeat;
				 -webkit-box-shadow: 0 5px 8px 0 #aaa;
				 -moz-box-shadow: 0 5px 8px 0 #aaa;
				 box-shadow: 0 5px 8px 0 #aaa;
				 background-position: top!important;
				 background-image: var(--background-color, url(https://media.dndbeyond.com/encounter-builder/static/media/stat-block-top-texture.70eb7c244ee206f35cc0.png),url(https://media.dndbeyond.com/encounter-builder/static/media/paper-texture.88243187e307464c5837.png)) !important;
				 background-size: 100%, cover !important;
			}
			.stat-block-background:after,.stat-block-background:before {
				 content: "";
			     display: block;
			     background: url(https://www.dndbeyond.com/Content/Skins/Waterdeep/images/mon-summary/stat-bar-book.png) 50%;
			     background-size: 100% 100%;
			     height: 6px;
			     position: absolute;
			     left: -3px;
			     right: -3px;
			}
			.block-torn-paper,.epigraph,.epigraph--with-author {
				 overflow: auto;
				 background: var(--background-color, var(--theme-quote-bg-color,#fff));
				 color: var(--theme-quote-fg-color,#242527);
				 margin: 40px 0;
				 line-height: 1.6;
				 font-size: 14px;
				 border: solid transparent;
				 border-width: 20px 10px;
				 border-image-source: var(--theme-quote-border,url(https://media.dndbeyond.com/ddb-compendium-client/5f1f1d66d16be68cf09d6ca172f8df92.png));
				 border-image-repeat: repeat;
				 border-image-slice: 20 10 20 10 fill;
				 padding: 10px;
				 position: relative 
			}
			.epigraph--with-author p:last-child {
				 font-style: italic;
				 text-align: right 
			}
			.rules-text {
				 overflow: auto;
				 display: block;
				 margin: 30px 0;
				 line-height: 1.6;
				 font-size: 14px;
				 color: var(--theme-rules-text-fg-color,#242527);
				 border-color: transparent;
				 border-style: solid;
				 border-width: 15px 20px;
				 border-image-repeat: repeat;
				 border-image-slice: 21 30 21 30 fill;
				 background-color: transparent;
				 padding: 20px 10px 10px;
				 position: relative;
				 border-image-source: var(--theme-rules-text-border,url(https://media.dndbeyond.com/ddb-compendium-client/463d4668370589a1a73886611645df7e.png));
				 -webkit-filter: drop-shadow(0 5px 8px #ccc);
				 filter: drop-shadow(0 5px 8px #ccc) 
			}
			.rules-text p:first-child {
				 text-transform: uppercase;
				 font-weight: 700 
			}
			.read-aloud-text {
				 overflow: auto;
				 display: block;
				 margin: 30px 0;
				 line-height: 1.6;
				 font-size: 14px;
				 color: var(--theme-read-aloud-fg-color,#242527);
				 border: 8px solid transparent;
				 border-image-repeat: repeat;
				 border-image-slice: 8 8 8 8 fill;
				 background-color: transparent;
				 padding: 20px 20px 10px!important;
				 position: relative;
				 border-image-source: var(--theme-read-aloud-border,url(https://media.dndbeyond.com/ddb-compendium-client/146117d0758df55ed5ff299b916e9bd1.png)) 
			}
			.custom-stat{
				 font-weight:bold;
				 border: 1px dotted #666;
			}
			.custom-avghp.custom-stat {
				 color: #F00;
			}
			.custom-hp-roll.custom-stat {
				 color: #8f03b3;
			}
			.custom-initiative.custom-stat{
				 color: #007900;
			}
			.custom-challenge-rating.custom-stat{
				 color: #007979;
			}
			.custom-pc-sheet.custom-stat{
				 color: #08a1e3;
			}
			.abovevtt-slash-command-journal{
				 color: #b43c35;
			}
			.custom-ac.custom-stat{
				 color: #00F;
			}
			/***** NEW STAT BLOCKS ****/
			.stat-block {
				 --compendium-p-bottom: 0;
				 border: 1px solid #a7a3a0;
				 background-color: var(--background-color, #fefcef);
				 padding: 10px;
				 position: relative;
				 background-repeat: no-repeat;
				 box-shadow: 0 5px 8px 0 var(--stat-block-shadow,#aaa);
				 background-position: top;
				 background: var(--background-color, var(--stat-block-bg-override,#f6f3ee));
				 font-size: 16px;
				 line-height: 19.6px;
				 border-radius: 8px;
				 outline: 1px solid #a7a3a0;
				 outline-offset: -4px;
				 font-family: var(--stat-block-font,Roboto,Helvetica,sans-serif);
				 columns: 384px 2 
			}
			.stat-block :is(h2,h3,h4,h5) {
				 --header-font-override: 22px;
				 font-family: Roboto Condensed;
				 text-transform: uppercase;
				 font-weight: 700;
				 margin-right: 8px;
				 margin-block-end:0
			}
			.stat-block :is(h2,h3,h4,h5):after {
				 content: "";
				 display: block;
				 width: 100%;
				 margin: 2px auto 8px;
				 height: 1px;
				 background: var(--monster-header-underline,#7a3c2f);
				 column-span: all 
			}
			.stat-block p {
				 break-inside: avoid;
				 font-size: 15px;
				 line-height: 1.4 
			}
			.stat-block p+p {
				 --compendium-p-top: 10px 
			}
			.stat-block p:first-of-type {
				 margin-top: 0;
				 font-style: italic;
				 opacity: .8 
			}
			.stat-block p:first-of-type+p {
				 --compendium-p-top: 16px 
			}
			.stat-block :is(ol,ul,dl) {
				 margin-bottom: 0;
				 padding-top: 0 
			}
			.monster-header {
				 padding-top: 4px;
				 letter-spacing: .35px;
				 font-weight: 500;
				 color: var(--monster-header-color,#5b160c);
				 font-size: var(--monster-trait-header-size,22px);
				 font-family: var(--monster-trait-header-font,"Roboto Condensed",Helvetica,sans-serif);
				 border-bottom: 2px solid var(--monster-header-underline,#7a3c2f);
				 font-variant: small-caps; 
			}
			.monster-header+p {
				 break-before: avoid 
			}
			.stat-block .stats {
				 display: flex;
				 gap: 10px 
			}
			.stat-block .stats+p {
				 margin-top: 10px 
			}
			.stat-block .stats table.abilities-saves {
				 --theme-table-row-color: transparent;
				 flex: 1 1 auto;
				 line-height: 24px;
				 background: revert;
				 border: none;
				 font-size: 16px;
				 break-inside: avoid 
			}
			.stat-block .stats table.abilities-saves.physical {
				 --stats-score: #ede6d9;
				 --stats-mods: #ded4cc;
				 --stats-score-hover: rgba(153,127,109,0.49019607843137253);
				 --stats-mods-hover: rgba(153,109,114,0.49019607843137253) 
			}
			.stat-block .stats table.abilities-saves.mental {
				 --stats-score: #d8dad1;
				 --stats-mods: #d0caca;
				 --stats-score-hover: rgba(109,141,153,0.49019607843137253);
				 --stats-mods-hover: rgba(117,109,153,0.49019607843137253) 
			}
			.stat-block .stats table.abilities-saves thead {
				 border: none;
				 height: revert;
				 min-height: 45px 
			}
			.stat-block .stats table.abilities-saves thead tr {
				 height: revert;
				 min-height: 45px 
			}
			.stat-block .stats table.abilities-saves thead tr th {
				 padding: 5px 2px 0!important;
				 background: inherit;
				 color: inherit;
				 vertical-align: bottom;
				 border: none;
				 text-transform: uppercase;
				 font-weight: 500;
				 font-size: 14px 
			}
			.stat-block .stats table.abilities-saves tbody {
				 border: none 
			}
			.stat-block .stats table.abilities-saves tbody tr {
				 background-color: var(--theme-table-row-color,#fdfdfd);
				 color: var(--theme-table-header-fg-color,#222) 
			}
			.stat-block .stats table.abilities-saves tbody tr:hover {
				 background-color: var(--stats-hover) 
			}
			.stat-block .stats table.abilities-saves tbody tr:hover :nth-child(-n+3) {
				 background-color: var(--stats-score-hover) 
			}
			.stat-block .stats table.abilities-saves tbody tr:hover :nth-child(n+3) {
				 background-color: var(--stats-mods-hover) 
			}
			.stat-block .stats table.abilities-saves tbody tr :nth-child(-n+3) {
				 background-color: var(--stats-score) 
			}
			.stat-block .stats table.abilities-saves tbody tr :nth-child(n+3) {
				 background-color: var(--stats-mods) 
			}
			.stat-block .stats table.abilities-saves tbody th {
				 text-transform: uppercase;
				 font-weight: 700;
				 border: none;
				 padding-left: 6px;
				 font-size: 16px 
			}
			.stat-block .stats table.abilities-saves tbody td {
				 min-width: revert;
				 padding: 5px 10px!important;
				 border: none;
				 font-size: 16px 
			}
			.stat-block .stats table.abilities-saves tr :is(th,td) {
				 transition: .3s 
			}
			.stat-block p:nth-of-type(2) strong+strong {
				 margin-left: 30px 
			}
			.stat-block figure {
				 position: static;
				 margin: 0 auto 
			}
			.stat-block figure .artist-credit {
				 text-align: end;
				 right: 0;
				 left: 0;
				 bottom: -6px;
				 top: unset 
			}
			.ability-block {
			    font-size: 14px;
			    display: flex;
			    flex-wrap: wrap;
			    margin: 10px 0;
			    color: #4f1300;
			}
			.ability-block__stat {
			    width: 30%;
			    padding: 5px 0;
			    text-align: center;
			}

			.ability-block__heading {
			    font-weight: bold;
			}

			.ability-block__data {
			    display: flex;
			    flex-direction: row;
			    align-items: center;
			    justify-content: center;
			}

			.ability-block__modifier {
			    margin-left: 2px;
			}
			.mon-stat-block__meta {
			    font-style: italic;
			    margin-bottom: 15px;
			}
			.mon-stat-block__name {
			    color: #822000;
			    font-family: MrsEavesSmallCaps,Roboto,Open Sans,Helvetica,sans-serif;
			    font-size: 34px;
			    font-weight: 700;
			}
			.mon-stat-block__attribute, .mon-stat-block__feature {
			    color: #822000;
			    line-height: 1.2;
			    margin: 5px 0;
			}
			.mon-stat-block__name .mon-stat-block__name-link, 
			.mon-stat-block__name .mon-stat-block__name-link:active, 
			.mon-stat-block__name .mon-stat-block__name-link:hover, 
			.mon-stat-block__name .mon-stat-block__name-link:visited {
			    color: #822000;
			}
			.mon-stat-block__attribute-label, 
			.mon-stat-block__feature-label{
			        font-weight: 700;
			}
			.mon-stat-block{
			    padding: 15px 10px;
			}
			.more-info footer{
			    padding: 0px;
			}
			.mon-stat-block{
			    padding: 15px 10px;
			  
			}
			.ddbc-creature-block__name {
			    font-size: 30px;
			}
			.monster-details .more-info footer{
			    padding: 0px;
			    height: 20px;
			}

			.monster-details .more-info footer .source.monster-source {
			    font-size: inherit;
			    font-family: inherit;
			    font-style: inherit;
			    margin-top: 0px;
			    float:left;
			}
			.monster-details .more-info.details-more-info:after {
			    display:none
			}
			.monster-details .more-info-content{
			    padding: 0px !important;
			}
			.monster-details,
			.detail-content .image{
			    margin-bottom:0px;
			}
			.mon-stat-block__description-block h3, .mon-stat-block__description-block-heading {
			    border-bottom: 1px solid #822000;
			    color: #822000;
			    font-family: Scala Sans Offc,Roboto,Open Sans,Helvetica,sans-serif;
			    font-size: 24px;
			    font-weight: 400;
			    line-height: 1.4;
			    margin-bottom: 15px;
			    margin-top: 20px;
			}
			.mon-stat-block__name *{
			    color: #822000;
			    font-family: MrsEavesSmallCaps,Roboto,Open Sans,Helvetica,sans-serif;
			    font-size: 34px;
			    font-weight: 700;
			}		
			.ddbc-creature-block {
				--image-background: url(https://www.dndbeyond.com/Content/Skins/Waterdeep/images/mon-summary/stat-block-top-texture.png),url(https://www.dndbeyond.com/Content/Skins/Waterdeep/images/mon-summary/paper-texture.png);
				background: var(--background-color, var(--image-background));
			   	background-size: 100% auto;
			    background-position: top;
			    background-repeat: no-repeat,repeat;
			    position: relative;
			    box-shadow: 0 0 5px #979aa4;
			    border: 1px solid #d4d0ce;
			    padding: 15px 10px;
			    font-family: Scala Sans Offc,Roboto,Helvetica,sans-serif;
			    font-size: 15px;

			}

			.ddbc-creature-block:after,.ddbc-creature-block:before {
			    content: "";
			    display: block;
			    background: url(https://www.dndbeyond.com/Content/Skins/Waterdeep/images/mon-summary/stat-bar-book.png) 50%;
			    background-size: 100% 100%;
			    height: 6px;
			    position: absolute;
			    left: -3px;
			    right: -3px
			}

			.ddbc-creature-block:before {
			    top: -3px
			}

			.ddbc-creature-block:after {
			    bottom: -3px
			}
			.prof-checkbox {
				display: inline-flex;
				align-items: center;
				cursor: pointer !important;
				vertical-align: middle;
			}
			.prof-icon {
				width: 18px;
				height: 18px;
			}
			.base-circle {
				fill: none;
				stroke: color-mix(in srgb, var(--font-color, #333) 50%, transparent 0%) !important;
				stroke-width: 1;
			}

			.half-fill, .full-fill, .ring-stroke {
				opacity: 0;
				transition: opacity 0.15s ease;
			}

			.prof-checkbox[data-state="3"] .half-fill {
				opacity: 1;
			}

			.prof-checkbox[data-state="1"] .full-fill {
				opacity: 1;
			}

			.prof-checkbox[data-state="2"] .full-fill {
				opacity: 1;
			}
			.prof-checkbox[data-state="2"] .ring-stroke {
				opacity: 1;
				fill: none;
				stroke-width: 1;
			}

			.prof-checkbox .base-circle{
				stroke: color-mix(in srgb, var(--font-color, #333) 50%, transparent 0%) !important;
			}
			.prof-checkbox[data-state="3"] .half-fill {
				fill: var(--font-color, #333) !important;
			}

			.prof-checkbox[data-state="1"] .full-fill {

				fill: var(--font-color, #333) !important;
			}

			.prof-checkbox[data-state="2"] .full-fill {

				fill: var(--font-color, #333) !important;
			}
			.prof-checkbox[data-state="2"] .ring-stroke {
				fill: none !important;
				stroke: var(--font-color, #333) !important;
			}

			.dnd-sheet {
				font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
				color: var(--pc-template-text-color, #111);
				background-color: var(--pc-template-sheet-bg, #fff);
				width: 100%;
				margin: 0 auto;
				box-sizing: border-box;
				font-size: 11px;
				line-height: 1.2;
				@media screen and (max-width: 1023px) {
					i {
						box-sizing: initial;
						cursor: initial;
						display: initial;
						float: initial;
						padding: initial;
						position: initial;
						width: initial;
						height: initial;
					}
				}
				b{
				 font-weight: 600;
				}

				.table-row-drag-handle {
					width: 15px;
					min-width: 15px;
					padding: 0 4px;
					cursor: grab;
					color: var(--pc-template-text-muted, #888);
					user-select: none;
					text-align: center;
					font-size: 12px;
					line-height: 1;
				}
				.table-row-drag-handle:active {
					cursor: grabbing;
				}
				.avtt-equipment-weight-total {
					text-transform: none;
					white-space: nowrap;
					font-weight: bold;
					font-size: 10px;
				}
				svg.ritual-icon-svg {
					width: 10px;
					height: auto;
					margin-left:3px;
					vertical-align:middle;
				}
				.dnd-page {
					border: 2px solid var(--pc-template-border-color, #222);
					padding: 15px;
					margin-bottom: 30px;
					background: var(--pc-template-sheet-bg, #fff);
					page-break-after: always;
					box-sizing: border-box;
				}
				.header-box {
					border: 2px solid var(--pc-template-border-color, #222);
					padding: 8px;
					margin-bottom: 10px;
					display: flex;
					gap: 8px;
					background: var(--pc-template-header-bg, #fff);
					box-sizing: border-box;
				}
				.header-box .col {
					flex: 1;
					display: flex;
					flex-direction: column;
					justify-content: flex-end;
					box-sizing: border-box;
				}
				.header-box .char-name-box {
					flex: 2;
				}
				.box-field {
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					min-height: 24px;
					height: auto;
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
					color: var(--pc-template-text-color, #111);
					flex: 1;
				}
				.label {
					font-size: 8px;
					text-transform: uppercase;
					color: var(--pc-template-text-muted, #444);
					text-align: center;
					display: block;
					margin-top: 2px;
					font-weight: bold;
				}
				.main-container {
					display: flex;
					gap: 2px;
					box-sizing: border-box;
				}
				.left-column,
				.small-col {
					display: flex;
					flex-direction: column;
					gap: 2px;
					box-sizing: border-box;
					width: fit-content;
					max-width:240px;
				}
				.abilities-table-container, .skills-box {
					border: 1px solid var(--pc-template-border-color, #333);
					padding: 6px;
					background: var(--pc-template-sheet-bg, #fff);
					border-radius: 4px;
					box-sizing: border-box;
				}
				
				.abilities-table-container .prof-checkbox{
					scale:0.7;
				}
				.section-title {
					font-size: 10px;
					font-weight: bold;
					text-align: center;
					background: var(--pc-template-border-color, #222);
					color: #fff;
					padding: 3px;
					margin-bottom: 6px;
					border-radius: 2px;
					text-transform: uppercase;
					letter-spacing: 0.5px;
					position: relative;
					cursor: text;
				}
				.dnd-sheet-block-copy-button,
				.dnd-sheet-block-delete-button,
				.dnd-sheet-block-drag-handle {
					display: none !important;
					position: absolute !important;
					top: 3px;
					right: 28px;
					z-index: 2;
					border: 0;
					border-radius: 3px;
					width: 20px;
					height: 20px;
					box-sizing: border-box;
					overflow: hidden;
					padding: 1px;
					border: 1px solid #ddd;
					background: var(--pc-template-border-color, #222);
					color: #fff;
					line-height: 18px;
					cursor: pointer;
				}
				.dnd-sheet-block-copy-button .material-symbols-outlined,
				.dnd-sheet-block-delete-button .material-symbols-outlined,
				.dnd-sheet-block-drag-handle .material-symbols-outlined {
					display: block;
					width: 16px;
					height: 16px;
					font-size: 14px !important;
					line-height: 16px !important;
					overflow: hidden;
				}
				.dnd-sheet-block-copy-button svg,
				.dnd-sheet-block-delete-button svg,
				.dnd-sheet-block-drag-handle svg {
					display: block;
					width: 100% !important;
					height: 100% !important;
					max-width: 100%;
					max-height: 100%;
					fill: currentColor;
				}
				.dnd-sheet-block-delete-button {
					right: 4px;
				}
				.dnd-sheet-block-drag-handle {
					right: 52px;
					cursor: grab;
				}
				.dnd-sheet-block-drag-handle:active {
					cursor: grabbing;
				}
				.dnd-sheet-block-delete-button:hover {
					background: #9d2a2a;
				}
				.dnd-sheet.avtt-dnd-sheet-controls-unlocked .avtt-dnd-sheet-block:hover > .dnd-sheet-block-copy-button,
				.dnd-sheet.avtt-dnd-sheet-controls-unlocked .avtt-dnd-sheet-block:hover > .dnd-sheet-block-delete-button,
				.dnd-sheet.avtt-dnd-sheet-controls-unlocked .avtt-dnd-sheet-block:hover > .dnd-sheet-block-drag-handle {
					display: inline-flex !important;
					align-items: center;
					justify-content: center;
				}
				.dnd-sheet-block-placeholder {
					border: 1px dashed var(--pc-template-border-color, #222);
					background: var(--pc-template-box-bg, #fdfdfd);
					visibility: visible !important;
				}
				.heroic-inspiration{
					display: flex;
					align-items: center;
					justify-content: center;  
				}
				.add-table-row{
					outline: none;
					margin-top: 0;
					margin-bottom: 0;
					display: block;
					width: 100%;
					text-align: center;
					border: none;
					background: none;
					color: var(--pc-template-text-color, #999999);
					font-weight: 800;
					font-size: 16px;
					line-height: 18px;
				}
				.note-text .ui-sortable-placeholder {
					visibility: visible !important;
					background: rgba(0, 0, 0, 0.08);
				}
				
				.note-text .table-row-drag-handle {
					width: 15px;
					min-width: 15px;
					padding: 0 4px;
					cursor: grab;
					color: var(--pc-template-text-muted, #888);
					user-select: none;
					text-align: center;
					font-size: 12px;
					line-height: 1;
				}
				.note-text .table-row-drag-handle:active {
					cursor: grabbing;
				}
				table {
					width: 100%;
					border-collapse: collapse;
					text-align: center;
					font-size: 11px;
				}
				th {
					padding: 2px;
				}
				thead tr {
					border-bottom: 1px solid var(--pc-template-border-light, #222);
					font-size: 8px;
					text-transform: uppercase;
					color: var(--pc-template-text-muted, #444);
				}
				thead th:is(:first-child, .table-row-drag-handle+:nth-child(2)) {
					text-align: left;
				}
				tbody tr {
					border-bottom: 1px solid var(--pc-template-table-stripe, #eee);
					height: 25px;
				}
				tbody tr td {
					padding: 3px 2px;
					vertical-align: middle;
				}
				tbody tr td:is(:first-child, .table-row-drag-handle+:nth-child(2), :last-child) {
					text-align: left;
				} 
				.abilities-table-container table{
					white-space: nowrap;
				}	
				:is(.skills-box, .abilities-table-container) tbody  tr td:last-child{
					text-align: center;
				}

				.ability-score-field {
					display: inline-block;
					width: 22px;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 2px;
					background: var(--pc-template-box-bg, #fdfdfd);
					min-height: 14px;
					border-radius: 2px;
					box-sizing: border-box;
					color: var(--pc-template-text-color, #111);
				}
				.skill-row {
					display: flex;
					align-items: center;
					font-size: 9.5px;
					margin-bottom: 3px;
					gap: 4px;
				}
				.skill-row input {
					margin: 0;
				}
				.mod-bullet {
					min-width: 24px;
					height: 24px;
					border: 1px solid var(--pc-template-border-color, #444);
					text-align: center;
					font-size: 11px;
					line-height: 24px;
					background: var(--pc-template-header-bg, #f4f4f4);
					color: var(--pc-template-text-color, #111);
				}
				.skill-row span {
					color: var(--pc-template-text-muted, #777);
					font-size: 8px;
				}
				.mid-column,
				.col {
					flex: 1;
					display: flex;
					flex-direction: column;
					gap: 2px;
					box-sizing: border-box;
				}
				.combat-stats-grid {
					display: flex;
					gap: 6px;
					text-align: center;
					box-sizing: border-box;
				}
				.combat-metric {
					border: 2px solid var(--pc-template-border-light, #333);
					padding: 6px;
					flex: 1;
					text-align: center;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 4px;
					box-sizing: border-box;
					.custom-stat {
						font-weight: bold;
					}
				}
				.metric-val {
					font-size: 16px;
					font-weight: bold;
					margin-top: 4px;
				}
				.hp-box {
					border: 1px solid var(--pc-template-border-light, #333);
					padding: 6px;
					border-radius: 4px;
					box-sizing: border-box;
				}
				.hp-row {
					display: flex;
					gap: 6px;
					margin-bottom: 6px;
					box-sizing: border-box;
				}
				.hp-row.hp-input{
					font-size: 16px;
					font-weight: bold;
					strong{
						font-weight: bold;
					}
				}
				.hp-row .col {
					flex: 1;
					box-sizing: border-box;
				}
				.hp-subgrid {
					display: flex;
					gap: 4px;
					box-sizing: border-box;
				}
				.hp-subgrid > div {
					flex: 1;
					box-sizing: border-box;
					display:flex;
       				flex-direction: column;
				}
				.container-block {
					border: 1px solid var(--pc-template-border-light, #333);
					padding: 6px;
					border-radius: 4px;
					min-height: 110px;
					height: auto;
					background: var(--pc-template-sheet-bg, #fff);
					box-sizing: border-box;
				}
				.container-block.flex-1 {
					flex: 1;
				}
				.attacks-field {
					min-height: 120px;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
					color: var(--pc-template-text-color, #111);
				}
				.notes-field {
					min-height: 350px;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
					color: var(--pc-template-text-color, #111);
				}
				.features-field {
					min-height: 180px;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
					color: var(--pc-template-text-color, #111);
				}
				.equipment-field {
					min-height: 139px;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
					color: var(--pc-template-text-color, #111);
				}
				.col-container,
				.page2-grid {
					display: flex;
					gap: 2px;
					box-sizing: border-box;
				}
				:is(.col-container, .page2-grid) > .col {
					flex: 1;
					box-sizing: border-box;
				}
				.bio-block,
				.container-block,
				.notes-block {
					border: 1px solid var(--pc-template-border-light, #333);
					padding: 6px;
					border-radius: 4px;
					margin-bottom: 2px;
					background: var(--pc-template-sheet-bg, #fff);
					box-sizing: border-box;
					display: flex;
					flex-direction: column;
					position: relative;
				}
				.avtt-dnd-sheet-block {
					position: relative;
				}
				.bio-appearance { min-height: 90px; height: auto; border: 1px solid var(--pc-template-border-color, #444); padding: 4px; background: var(--pc-template-box-bg, var(--pc-template-box-bg, #fdfdfd)); border-radius: 3px; box-sizing: border-box; overflow-wrap: break-word; color: var(--pc-template-text-color, #111);}
				.bio-backstory { min-height: 140px; height: auto; border: 1px solid var(--pc-template-border-color, #444); padding: 4px; background: var(--pc-template-box-bg, #fdfdfd); border-radius: 3px; box-sizing: border-box; overflow-wrap: break-word; color: var(--pc-template-text-color, #111);}
				.bio-allies { min-height: 90px; height: auto; border: 1px solid var(--pc-template-border-color, #444); padding: 4px; background: var(--pc-template-box-bg, #fdfdfd); border-radius: 3px; box-sizing: border-box; overflow-wrap: break-word; color: var(--pc-template-text-color, #111);}
				.bio-traits-add { min-height: 100px; height: auto; border: 1px solid var(--pc-template-border-color, #444); padding: 4px; background: var(--pc-template-box-bg, #fdfdfd); border-radius: 3px; box-sizing: border-box; overflow-wrap: break-word; color: var(--pc-template-text-color, #111);}
				.traits-grid {
					display: grid;
					grid-template-columns: 1fr 1fr;
					gap: 8px;
					box-sizing: border-box;
				}
				.trait-box-field,
				.box-field {
					height: auto;
					border: 1px solid var(--pc-template-border-color, var(--pc-template-border-color, #444));
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
					flex:1;
				}
				.attunement-content {
					font-size: 11px;
					margin-top: 4px;
					box-sizing: border-box;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					overflow-wrap: break-word;
				}
				.attunement-content > div {
					margin-bottom: 2px;
				}
				.currency-container {
					display: flex;
					justify-content: flex-start;
					gap: 5px;
					box-sizing: border-box;
					margin-bottom: 2px;
				}
				.coin-slot {
					display: flex;
					align-items: center;
					gap: 4px;
					font-size: 11px;
					font-weight: bold;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 2px 4px;
					border-radius: 3px;
					background: var(--pc-template-header-bg, #f9f9f9);
					box-sizing: border-box;
				}
				.coin-input {
					height: auto;
					border: 1px solid #ccc;
					background: transparent;
					text-align: right;
					display: inline-block;
					padding: 3px;
					width: fit-content;
					min-width: 30px;
				}
				.treasure-field {
					min-height: 80px;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
				}
				.spellcasting-field {
					min-height: 120px;
					height: auto;
					border: 1px solid var(--pc-template-border-color, #444);
					padding: 4px;
					background: var(--pc-template-box-bg, #fdfdfd);
					border-radius: 3px;
					box-sizing: border-box;
					overflow-wrap: break-word;
				}

			}
			@font-face {
			  font-family: "Tiamat Condensed SC Regular";
			  src: url("https://www.dndbeyond.com/fonts/tiamatcondensedsc-regular-webfont.woff2") format("woff2");
			}
			@font-face {
			    font-family: "Roboto";
			    src: url("https://www.dndbeyond.com/fonts/roboto-regular.woff2") format("woff2")
			}

			@font-face {
			    font-family: "Roboto Condensed";
			    src: url("https://www.dndbeyond.com/fonts/robotocondensed-regular-webfont.woff2") format("woff2")
			}
			@import url("//fonts.googleapis.com/css?family=Roboto+Condensed:400,700|Roboto:400,500,700|Gloria+Hallelujah:400,700");@font-face {
			    font-family: 'Roboto Regular';
			    src: url("https://www.dndbeyond.com/fonts/roboto-regular.woff2") format("woff2")
			}

			@font-face {
			    font-family: 'Tiamat Condensed SC Regular';
			    src: url("https://www.dndbeyond.com/fonts/tiamatcondensedsc-regular-webfont.woff2") format("woff2")
			}

			@font-face {
			    font-family: 'Scala Sans Offc';
			    src: url("../fonts/ScalaSansOffc-Bold.ttf") format("truetype");
			    font-weight: bold;
			    font-style: normal
			}

			@font-face {
			    font-family: 'Scala Sans Offc';
			    src: url("../fonts/ScalaSansOffc.ttf") format("truetype");
			    font-weight: normal;
			    font-style: normal
			}

			@font-face {
			    font-family: 'Scala Sans Offc';
			    src: url("../fonts/ScalaSansOffc-BoldIta.ttf") format("truetype");
			    font-weight: bold;
			    font-style: italic
			}

			@font-face {
			    font-family: 'Scala Sans Offc';
			    src: url("../fonts/ScalaSansOffc-Ita.ttf") format("truetype");
			    font-weight: normal;
			    font-style: italic
			}

			@font-face {
			    font-family: 'Scala Sans SC Offc';
			    src: url("../fonts/ScalaSansScOffc.ttf") format("truetype");
			    font-weight: normal;
			    font-style: normal
			}

			@font-face {
			    font-family: 'Scala Sans SC Offc';
			    src: url("../fonts/ScalaSansScOffc-Bold.ttf") format("truetype");
			    font-weight: bold;
			    font-style: normal
			}

			@font-face {
			    font-family: 'MrsEavesSmallCaps';
			    src: url("../fonts/MrsEavesSmallCaps.ttf") format("truetype");
			    font-weight: 100;
			    font-style: normal
			}

			@font-face {
			    font-family: 'DearSarahPro';
			    src: url("../fonts/DearSarahPro.ttf") format("truetype");
			    font-weight: 100;
			    font-style: normal
			}
			
			/***** END NEW STAT BLOCKS ****/
			.avtt-tinymce-add-row{
				outline: none;
				display: block;
				box-sizing: border-box;
				margin: 2px 0 10px;
				padding: 2px 0;
				text-align: center;
				border: 1px dashed var(--border-color, #999);
				border-radius: 4px;
				background: none;
				color: var(--text-color, #999999);
				font-weight: 800;
				font-size: 16px;
				line-height: 18px;
				cursor: pointer;
			}
			.avtt-tinymce-add-row:hover{
				background: color-mix(in srgb, var(--text-color, #111) 8%, transparent 92%);
			}
		`
	}
	edit_note(id, statBlock = false, {listItem, customization} = {}) {
		$(`.ui-dialog:not(.resize_drag_window) div.note[data-id='${id}']`)?.dialog("close");
		$(`.resize_drag_window[id="${id}"]`).remove();
		this.close_all_notes();
		let self=this;
		
		let note=$("<div class='note'></div>");
		let form=$("<form></form>");
		let tmp=uuid();
		let ta=$("<textarea id='"+tmp+"' name='ajax_text' class='j-wysiwyg-editor text-editor' data-note-id='"+id+"'></textarea>");
		ta.css('width','100%');
		ta.css('height','100%');
		form.append(ta);
		
		note.append(form);
		
		if(self.notes[id]){
			ta.text(self.notes[id].text);
		}
		
		note.attr('title',self.notes[id].title);
		
		$("#site-main").append(note);
		note.dialog({
			draggable: true,
			width: 900,
			height: 600,
			position: {
			   my: "center center",
			   at: "center center",
			   of: window
			},
			open: function(event, ui){
				let btn_view=$(`<button class='journal-view-button journal-button'><img height="10" src="${window.EXTENSION_PATH}assets/icons/view.svg"></button>"`);
				$(this).siblings('.ui-dialog-titlebar').prepend(btn_view);
				btn_view.click(function(){	
					self.close_all_notes();
					self.display_note(id, statBlock);
				});
			},
			close: function( event, ui ) {
				let taid=$(event.target).find("textarea").attr('id');
				tinyMCE.get(taid).execCommand('mceSave');
				$(this).remove();
			}
		});

		$("[role='dialog']").draggable({
			containment: "#windowContainment",
			start: function () {
				$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));
			},
			stop: function () {
				$('.iframeResizeCover').remove();			
			}
		});
		$("[role='dialog']").resizable({
			start: function () {
				$("#resizeDragMon, .note:has(iframe) form .mce-container-body, #sheet").append($('<div class="iframeResizeCover"></div>'));
			},
			stop: function () {
				$('.iframeResizeCover').remove();			
			}
		});
		frame_z_index_when_click(note.parent(), true);
		
		const debounceNoteSave = mydebounce(function(e, editor){
		    if(editor.isDirty()){
				let parser = new DOMParser()
				let html = parser.parseFromString(editor.getContent(), 'text/html');
				const body = $(html).find('body')// we do this to get rid of style tags used in templates that aren't needed to be stored - it was causing notes to be too large from message size limits
				const avttImages = body.find('img[data-src*="above-bucket-not-a-url"]');
				avttImages.attr('src', '');
				avttImages.attr('href', '');
				body.find('.avtt-dnd-sheet-block').removeClass('avtt-dnd-sheet-block');
				body.find('[data-avtt-block-positioned]').each(function(){
					this.style.removeProperty('position');
					this.removeAttribute('data-avtt-block-positioned');
				});
				self.notes[id].text = basic_sanitize_html(body.html()); 
		    	self.notes[id].plain = editor.getContent({ format: 'text' });
		    	self.notes[id].statBlock = statBlock;
		    	self.persist();
		    }
		}, 800)

		const contentStyles = this.content_styles()
		
		tinyMCE.init({
			selector: '#' + tmp,
			menubar: false,
			end_container_on_empty_block: true,
			style_formats:  [
				{ title: 'Headers', items: [
				  { title: 'Statblock Header', block: 'p', classes: 'monster-header' },
			      { title: 'h1', block: 'h1' },
			      { title: 'h2', block: 'h2' },
			      { title: 'h3', block: 'h3' },
			      { title: 'h4', block: 'h4' },
			      { title: 'h5', block: 'h5' },
			      { title: 'h6', block: 'h6' }
			    ] },
				{ title: 'Containers', items: [
			      { title: 'Quote Box', block: 'div', wrapper: true, classes: 'text--quote-box'},
			      { title: 'Rules Text', block: 'div', wrapper: true, classes: 'rules-text' },
			      { title: 'Ripped Paper', block: 'div', wrapper: true, classes: 'block-torn-paper' },
			      { title: 'Read Aloud Text', block: 'div', wrapper: true, classes: 'read-aloud-text' },
			      { title: 'Stat Block Paper (1 Column)', block: 'div', wrapper: true, classes: 'Basic-Text-Frame stat-block-background one-column-stat' },
			      { title: 'Stat Block Paper (2 Column)', block: 'div', wrapper: true, classes: 'Basic-Text-Frame stat-block-background' },
			      { title: 'For DM Eyes Only', block: 'div', wrapper: true, classes: 'dm-eyes-only' },
				  { title: 'DM Screen Chunk - won\'t be auto split into columns when used with the DM Screen', block: 'div', wrapper: true, classes: 'dmScreenChunk' },
				  { title: 'Add Ability Tracker; Format: "Wild Shape 2"', inline: 'span', wrapper:true, classes: 'note-tracker'},
			      { title: 'Ignore AboveVTT auto formating', inline: 'span', wrapper: true, classes: 'ignore-abovevtt-formating' },
			      { title: 'Embed Site in Journal', inline: 'span', wrapper: true, classes: 'journal-site-embed'},
				  { title: 'Embed DDB Section Directly in Note', inline: 'span', wrapper: true, classes: 'journal-ddb-section-embed'}
				] },
			    { title: 'Custom Statblock Stats', items: [
			      { title: 'AC', inline: 'b', classes: 'custom-ac custom-stat'},
			      { title: 'Average HP', inline: 'b',classes: 'custom-avghp custom-stat' },
			      { title: 'HP Roll', inline: 'b', classes: 'custom-hp-roll custom-stat' },
			      { title: 'Initiative', inline: 'b', classes: 'custom-initiative custom-stat' },
			      { title: 'CR', inline: 'b', classes: 'custom-challenge-rating custom-stat' },
			      { title: 'Name', inline: 'b', classes: 'custom-name custom-stat'},
				  { title: 'Default Image', inline: 'b', classes: 'custom-image custom-stat'},
				  { title: 'Custom PC Sheet Link', inline: 'b', classes: 'custom-pc-sheet custom-stat' },
			      { title: 'AboveVTT Slash Command Roll Button', inline: 'span', classes: 'abovevtt-slash-command-journal custom-stat' }
			   	]}
			],
			plugins: 'save,hr,image,link,lists,media,paste,tabfocus,textcolor,colorpicker,autoresize, code, table, template',
			table_cell_advtab: true,
			add_toolbar: "template",
			templates: [
			    {
			      "title": "2014 Monster Sheet",
			      "description": "Add a monster sheet template",
			      "content": `<style id='contentStyles'>${contentStyles}</style><div class="Basic-Text-Frame stat-block-background one-column-stat" style="font-family: 'Scala Sans Offc', Roboto, Helvetica, sans-serif;">
								<div class="mon-stat-block__name"><span class="mon-stat-block__name-link"> Bandit Captain <br /></span></div>
								<div class="mon-stat-block__meta">Medium Humanoid (Any Race), Any Non-Lawful Alignment</div>
								<p><img class="mon-stat-block__separator-img" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg" alt="" /></p>
								<p><strong>Armor Class</strong>&nbsp;15&nbsp;(studded leather)<br /><strong>Hit Points</strong>&nbsp;65&nbsp;(10d8 + 20)<br /><strong>Speed</strong>&nbsp;30 ft</p>
								<p><img class="mon-stat-block__separator-img" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg" alt="" /></p>
								<table style="height: 61px;" width="364" cellspacing="0" cellpadding="0">
								<tbody>
								<tr>
								<td style="text-align: center;"><strong>STR</strong></td>
								<td style="text-align: center;"><strong>DEX</strong></td>
								<td style="text-align: center;"><strong>CON</strong></td>
								<td style="text-align: center;"><strong>INT</strong></td>
								<td style="text-align: center;"><strong>WIS</strong></td>
								<td style="text-align: center;"><strong>CHA</strong></td>
								</tr>
								<tr>
								<td style="text-align: center;"><span style="font-size: 10pt;">15&nbsp;</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">16&nbsp;</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">14&nbsp;</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">14&nbsp;</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">11</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">14&nbsp;</span></td>
								</tr>
								<tr>
								<td style="text-align: center;"><span style="font-size: 10pt;">(+2)</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">(+3)</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">(+2)</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">(+2)</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">(+0)</span></td>
								<td style="text-align: center;"><span style="font-size: 10pt;">(+2)</span></td>
								</tr>
								</tbody>
								</table>
								<p><img class="mon-stat-block__separator-img" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg" alt="" /></p>
								<p><strong>Saving Throws</strong>&nbsp;STR +4, DEX +5, WIS +2<br /><strong>Skills&nbsp;</strong>Athletics&nbsp;+4,&nbsp;Deception&nbsp;+4<br /><strong>Senses&nbsp;</strong>Passive Perception 10<br /><strong>Languages&nbsp;</strong>Any two languages<br /><strong>Challenge&nbsp;</strong>2 (450 XP)&nbsp; &nbsp;<strong>Proficiency Bonus</strong>&nbsp;+2<br /><br /><img class="mon-stat-block__separator-img" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg" alt="" /><br />&nbsp;</p>
								<div class="mon-stat-block__description-block-heading">Actions</div>
								<p><br />Multiattack.&nbsp;The captain makes three melee attacks: two with its scimitar and one with its dagger. Or the captain makes two ranged attacks with its daggers.</p>
								<p>Scimitar.&nbsp;Melee Weapon Attack:&nbsp;DC 17 |&nbsp;+5&nbsp;to hit, reach 5 ft., one target.&nbsp;Hit:&nbsp;6&nbsp;(1d6 + 3)&nbsp;slashing damage.</p>
								<p>Dagger.&nbsp;Melee or&nbsp;Ranged Weapon Attack:&nbsp;DC 17 |&nbsp;+5&nbsp;to hit, reach 5 ft. or range 20/60 ft., one target.&nbsp;Hit:&nbsp;5&nbsp;(1d4 + 3)&nbsp;piercing damage.</p>
								<p><img class="mon-stat-block__separator-img" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg" alt="" /></p>
								<div class="mon-stat-block__description-block-heading">Reactions</div>
								<p><br />Parry.&nbsp;The captain adds 2 to its AC against one melee attack that would hit it. To do so, the captain must see the attacker and be wielding a melee weapon.</p>
					</div>`
			    },
			    {
			    	"title": "2024 Monster Sheet",
			    	"description": "Add a monster sheet template",
			    	"content": `<style id='contentStyles'>${contentStyles}</style><div class="stat-block">
						<div class="monster-header">Skeleton</div>
						<p>Medium Undead, Lawful Evil</p>
						<p><strong>AC</strong> 13 <strong>Initiative</strong> +3 (13)</p>
						<p><strong>HP</strong> 13 (2d8 + 4)</p>
						<p><strong>Speed</strong> 30 ft.</p>
						<div class="stats">
						<div class="table-overflow-wrapper">
						<table class="physical abilities-saves">
						<thead>
						<tr>
						<th>&nbsp;</th>
						<th>&nbsp;</th>
						<th>Mod</th>
						<th>Save</th>
						</tr>
						</thead>
						<tbody>
						<tr>
						<th>STR</th>
						<td>10</td>
						<td>+0</td>
						<td>+0</td>
						</tr>
						<tr>
						<th>DEX</th>
						<td>16</td>
						<td>+3</td>
						<td>+3</td>
						</tr>
						<tr>
						<th>CON</th>
						<td>15</td>
						<td>+2</td>
						<td>+2</td>
						</tr>
						</tbody>
						</table>
						</div>
						<div class="table-overflow-wrapper">
						<table class="mental abilities-saves">
						<thead>
						<tr>
						<th>&nbsp;</th>
						<th>&nbsp;</th>
						<th>Mod</th>
						<th>Save</th>
						</tr>
						</thead>
						<tbody>
						<tr>
						<th>INT</th>
						<td>6</td>
						<td>-2</td>
						<td>-2</td>
						</tr>
						<tr>
						<th>WIS</th>
						<td>8</td>
						<td>-1</td>
						<td>-1</td>
						</tr>
						<tr>
						<th>CHA</th>
						<td>5</td>
						<td>-3</td>
						<td>-3</td>
						</tr>
						</tbody>
						</table>
						</div>
						</div>
						<p><strong>Vulnerabilities</strong> Bludgeoning</p>
						<p><strong>Immunities</strong> Poison; Exhaustion, Poisoned</p>
						<p><strong>Gear</strong> Shortbow, Shortsword</p>
						<p><strong>Senses&nbsp;</strong>Darkvision 60 ft., Passive Perception 9</p>
						<p><strong>Languages</strong> Understands the languages it knew in life but can&rsquo;t speak</p>
						<p><strong>CR</strong> 1/4 (XP 50; PB +2)</p>
						<p class="monster-header">Actions</p>
						<p><strong><em>Shortsword.</em></strong> <em>Melee Attack Roll:</em> +5, reach 5 ft. <em>Hit:</em> 6 (1d6 + 3) Piercing damage.</p>
						<p><strong><em>Shortbow.</em></strong> <em>Ranged Attack Roll:</em> +5, range 80/320 ft. <em>Hit:</em> 6 (1d6 + 3) Piercing damage.</p>
						</div>`
			    },
			    {
			    	"title": "Caster Spell List",
			    	"description": "Add a spell block for casters.",
			    	"content": `<style id='contentStyles'>${contentStyles}</style><p>Spellcasting. The mage is a 9th-level spellcaster. Its spellcasting ability is Intelligence (spell save DC 14, +6 to hit with spell attacks). The mage has the following wizard spells prepared:</p>
<p>Cantrips (at will): fire bolt, light, mage hand, prestidigitation</p>
<p>1st level (4 slots): detect magic, mage armor, magic missile, shield</p>
<p>2nd level (3 slots): misty step, suggestion</p>
<p>3rd level (3 slots): counterspell, fireball, fly</p>
<p>4th level (3 slots): greater invisibility, ice storm</p>
<p>5th level (1 slot): cone of cold</p>`
			    },
				{
					"title": "Fillable Character Sheet",
					"description": "Adds a fillable character sheet to the note. Has limited edit capabilites for Players.",
					"content": `
					<style id='contentStyles'>${contentStyles}</style>
					<div class="dnd-sheet">
						<div class="dnd-page">
							<div class="header-box">
								<div class="col char-name-box">
									<div class="box-field" contenteditable="true">&nbsp;</div>
									<span class="label">Character Name</span>
								</div>
								<div class="col">
									<div class="box-field" contenteditable="true">&nbsp;</div>
									<span class="label">Class &amp; Level</span>
								</div>
								<div class="col">
									<div class="box-field" contenteditable="true">&nbsp;</div>
									<span class="label">Background</span>
								</div>
								<div class="col">
									<div class="box-field" contenteditable="true">&nbsp;</div>
									<span class="label">Species (Race)</span>
								</div>
								<div class="col">
									<div class="box-field" contenteditable="true">&nbsp;</div>
									<span class="label">Alignment</span>
								</div>
								<div class="col">
									<div class="box-field" contenteditable="true">&nbsp;</div>
									<span class="label">XP</span>
								</div>
							</div>
							<div class="col-container">
								<div class="small-col">
									<div class="abilities-table-container">
										<div class="section-title">Abilities</div>
										<div class="box-field">
											<table contenteditable="true">
												<thead>
													<tr>
														<th>Ability</th>
														<th>Mod</th>
														<th>Save</th>
														<th>Score</th>
													</tr>
												</thead>
												<tbody>
													<tr>
														<td>Str</td>
														<td>+0</td>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>+0</td>
														<td>10</td>
													</tr>
													<tr>
														<td>Dex</td>
														<td>+0</td>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>+0</td>
														<td>10</td>
													</tr>
													<tr>
														<td>Con</td>
														<td>+0</td>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>+0</td>
														<td>10</td>
													</tr>
													<tr>
														<td>Int</td>
														<td>+0</td>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>+0</td>
														<td>10</td>
													</tr>
													<tr>
														<td>Wis</td>
														<td>+0</td>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>+0</td>
														<td>10</td>
													</tr>
													<tr>
														<td>Cha</td>
														<td>+0</td>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>+0</td>
														<td>10</td>
													</tr>
												</tbody>
											</table>
										</div>
									</div>
									<div class="skills-box">
										<div class="section-title">Skills</div>
										<div class="box-field">
											<table contenteditable="true">
												<tbody>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Acrobatics</td>
														<td>Dex</td>
													</tr>
													<tr>
														<td><span data-state="1" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Animal Handling</td>
														<td>Wis</td>
													</tr>
													<tr>
														<td><span data-state="2" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Arcana</td>
														<td>Int</td>
													</tr>
													<tr>
														<td><span data-state="3" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Athletics</td>
														<td>Str</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Deception</td>
														<td>Cha</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>History</td>
														<td>Int</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Insight</td>
														<td>Wis</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Intimidation</td>
														<td>Cha</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Investigation</td>
														<td>Int</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Medicine</td>
														<td>Wis</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Nature</td>
														<td>Int</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Perception</td>
														<td>Wis</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Performance</td>
														<td>Cha</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Persuasion</td>
														<td>Cha</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Religion</td>
														<td>Int</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Sleight of Hand</td>
														<td>Dex</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Stealth</td>
														<td>Dex</td>
													</tr>
													<tr>
														<td><span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span></td>
														<td>+0</td>
														<td>Survival</td>
														<td>Wis</td>
													</tr>
												</tbody>
											</table>
										</div>
									</div>
								</div>
								<div class="col">
									<div class="col-container">
										<div class="combat-metric"><span class="label">Armor Class</span>
											<div class="metric-val" contenteditable="true">16
											</div>
										</div>
										<div class="combat-metric"><span class="label">Initiative</span>
											<div class="metric-val" contenteditable="true">+1</div>
										</div>
										<div class="combat-metric"><span class="label">Speed</span>
											<div class="metric-val" contenteditable="true">30 ft.</div>
										</div>
										<div class="combat-metric"><span class="label">Proficiency Bonus</span>
											<div class="metric-val" contenteditable="true">+2</div>
										</div>
										<div class="combat-metric">
											<span class="label">Heroic Inspiration</span>
											<div class="box-field heroic-inspiration"><input type="checkbox" id="template-heroic-inspiration"></div>
										</div>
									</div>
									<div class="hp-box">
										<div class="hp-row hp-input">
											<div class="col"><span class="label">Current Hit Points</span>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
											<div class="col"><span class="label">Maximum Hit Points</span>
												<div class="box-field" contenteditable="true">10</div>
											</div>
											<div class="col"><span class="label">Temporary Hit Points</a></span>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
										</div>
										<div class="hp-row">	
											<div class="col">
												<div class="hp-subgrid">
													<div><span class="label">Hit Dice</span>
														<div class="box-field" contenteditable="true"><input type="checkbox" /> 1d10</div>
													</div>
													<div><span class="label">Defenses</span>
														<div class="box-field" contenteditable="true">&nbsp;</div>
													</div>
													<div><span class="label">Conditions</span>
														<div class="box-field" contenteditable="true">&nbsp;</div>
													</div>
													<div><span class="label">Death Saves</span>
														<div class="box-field" contenteditable="true">&nbsp;</div>
													</div>
												</div>
											</div>
										</div>
									</div>
									<div class="container-block">
										<div class="section-title">Attacks &amp; Spellcasting</div>
										<div class="attacks-field"><br />
											<table contenteditable="true">
												<thead>
													<tr>
														<th>Weapon/ability</th>
														<th>Attack/Save</th>
														<th>Damage</th>
														<th>Notes</th>
													</tr>
												</thead>
												<tbody>
													<tr>
														<td>[magicItem]Dagger of Venom[/magicItem]</td>
														<td>+1</td>
														<td>1d4+1 piercing</td>
														<td>DC15 Con (2d10) Poison , [wprop]Nick[/wprop]</td>
													</tr>
													<tr>
														<td>Handaxe</td>
														<td>+0</td>
														<td>(1d6) slashing</td>
														<td>[wprop]Light[/wprop], [wprop]Thrown[/wprop](20/60)</td>
													</tr>
													<tr>
														<td>[spell]Acid Splash[/spell]</td>
														<td>10 DEX</td>
														<td>(1d6) acid</td>
														<td>5-foot-radius Sphere</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
												</tbody>
											</table>
										</div>
									</div>
									<div class="container-block">
										<div class="section-title">Spellcasting Notes / Summary</div>
										<div class="box-field" contenteditable="true">Spellcasting. Spell save DC 10, +0 to hit
											with spell attacks<br /> <br />Cantrips (at will): acid splash, light, mage hand,
											prestidigitation<br /><br />1st level (2 slots): detect magic, mage armor<br />
											<p>&nbsp;</p>
										</div>
									</div>
									<div class="container-block">
										<div class="section-title">Features &amp; Traits</div>
										<div class="box-field" contenteditable="true">
											<table>
												<tbody class="ui-sortable">
													<tr>
														<td>[track]Rage 2[/track]</td>
														<td>Str attack damage +2</td>
													</tr>
													<tr>
														<td>Savage Attacker</td>
														<td>Reroll weapon damage dice once per turn</td>
													</tr>
													<tr>
														<td>Darkvision 60ft.</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;Wild Shape</td>
														<td>&nbsp;<input type="checkbox" /><input type="checkbox" />&nbsp;/ Long Rest (1
															Recharge on Short Rest)</td>
													</tr>
												</tbody>
											</table>
										</div>
									</div>
								</div>
							</div>
						</div>
						<div class="dnd-page">
							<div class="col-container">
								<div class="col">
									<div class="container-block">
										<div class="section-title">Magic Item Attunement (3 Slots Available)</div>
										<div class="box-field" contenteditable="true">
											<div style="margin-bottom: 2px;"><input checked="checked"
													type="checkbox" />&nbsp;[magicItem]Cloak of Protection[/magicItem]</div>
											<div style="margin-bottom: 2px;"><input type="checkbox" /> Empty Slot</div>
											<div><input type="checkbox" /> Empty Slot</div>
										</div>
									</div>
									<div class="container-block">
										<div class="section-title">Additional Features &amp; Traits</div>
										<div class="box-field" contenteditable="true"><strong>Armor</strong>
											<div>&bull; Light Armor</div>
											<div><strong>Weapons</strong></div>
											<div>&bull; Simple Weapons</div>
											<div><strong>Tools</strong></div>
											<div>&bull; Herbalism Kit</div>
											<div><strong>Languages</strong></div>
											<div>&bull; Common</div>
										</div>
									</div>
									<div class="container-block">
										<div class="section-title">Character Appearance</div>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="container-block">
										<div class="section-title">Character Backstory</div>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="col-container">
										<div class="col">
											<div class="container-block">
												<div class="section-title">Personality Traits</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
											<div class="container-block">
												<div class="section-title">Bonds</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
										</div>
										<div class="col">
											<div class="container-block">
												<div class="section-title">Ideals</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
											<div class="container-block">
												<div class="section-title">Flaws</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
										</div>
									</div>
									<div class="container-block">
										<div class="section-title">Organization &amp; Allies</div>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
								</div>
								<div class="col">
									<div class="container-block">
										<div class="section-title">Treasure &amp; Currency</div>
										<div class="currency-container">
											<div class="coin-slot">CP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">SP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">EP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">GP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">PP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
										</div>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="container-block equipment-block">
										<div class="section-title">Equipment</div>
										<div class="equipment-field" contenteditable="true">
											<table>
												<thead>
													<tr>
														<th>Name</th>
														<th>Weight</th>
														<th>Qty</th>
														<th>Cost (gp)</th>
														<th>Notes</th>
													</tr>
												</thead>
												<tbody>
													<tr>
														<td>Cloak of Protection</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Dagger of Venom</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Rope</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Arrows</td>
														<td>&nbsp;</td>
														<td>20</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Rations</td>
														<td>&nbsp;</td>
														<td>10</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Healer's Kit</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>[track id=healersKit]10[/track] uses remaining</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
												</tbody>
											</table>
										</div>
									</div>
								</div>
							</div>
						</div>
						<div class="dnd-page">
							<div class="col">
								<div class="container-block">
									<div class="section-title">Notes</div>
									<div class="box-field" contenteditable="true">&nbsp;</div>
								</div>
							</div>
						</div>
					</div>
					`
				},
				{
					"title": "Fillable Character Sheet - Fullscreen Template",
					"description": "Adds a fillable character sheet to the note. This style is meant for full screen popout use. Has limited edit capabilities for Players.",
					"content": `
						<style id='contentStyles'>${contentStyles}</style>
						<div class="dnd-sheet">
							<div class="dnd-page">
								<div class="header-box" style="padding: 0px; border: none;">
									<div class="combat-stats-grid" style="flex: 6;">
										<div class="combat-metric" style="flex: 2;"><span class="label">Armor Class</span>
											<div class="metric-val" contenteditable="true">16</div>
										</div>
										<div class="combat-metric"><span class="label">Initiative</span>
											<div class="metric-val" contenteditable="true">+0</div>
										</div>
										<div class="combat-metric"><span class="label">Speed</span>
											<div class="metric-val" contenteditable="true">30 ft</div>
										</div>
										<div class="combat-metric"><span class="label">Proficiency Bonus</span>
											<div class="metric-val" contenteditable="true">+2</div>
										</div>
										<div class="combat-metric"><span class="label">Heroic <a class="tooltip-hover condition-tooltip"
													style="display: inline-block;" contenteditable="false"
													href="https://www.dndbeyond.com/compendium/rules/basic-rules/combat#Inspiration"
													target="_blank" data-tooltip-href="//www.dndbeyond.com/rules/80-tooltip"
													data-tooltip-json-href="//www.dndbeyond.com/conditions/80/tooltip-json">Inspiration</a></span>
											<div class="box-field heroic-inspiration"><input id="template-heroic-inspiration" type="checkbox" />
											</div>
										</div>
									</div>
									<div class="col char-name-box combat-metric"><span class="label">Character Name</span>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="col combat-metric" style="flex: 2;"><span class="label">Class &amp; Level</span>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="col combat-metric"><span class="label">Background</span>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="col combat-metric"><span class="label">Species (Race)</span>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="col combat-metric"><span class="label">Alignment</span>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
								</div>
								<div class="col-container">
									<div class="small-column">
										<div class="abilities-table-container">
											<div class="section-title">Abilities</div>
											<div class="box-field">
												<table class="ui-sortable" contenteditable="true">
													<thead>
														<tr>
															<th>Ability</th>
															<th>Mod</th>
															<th>Save</th>
															<th>Score</th>
														</tr>
													</thead>
													<tbody>
														<tr draggable="false">
															<td>Str</td>
															<td><span contenteditable="true">+0</span></td>
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span> <span style="letter-spacing: 1px;"><strong> +0</strong></span>
															</td>
															<td>10</td>
														</tr>
														<tr draggable="false">
															<td>Dex</td>
															<td><span contenteditable="true">+0</span></td>
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span> +0</td>
															<td>10</td>
														</tr>
														<tr draggable="false">
															<td>Con</td>
															<td><span contenteditable="true">+0</span></td>
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span> <span contenteditable="true">+0</span></td>
															<td>10</td>
														</tr>
														<tr draggable="false">
															<td>Int</td>
															<td>+0</td>
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span> <span contenteditable="true">+0</span></td>
															<td>10</td>
														</tr>
														<tr draggable="false">
															<td>Wis</td>
															<td><span contenteditable="true">+0</span></td>
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span> <span contenteditable="true">+0</span></td>
															<td>10</td>
														</tr>
														<tr draggable="false">
															<td>Cha</td>
															<td>+0</td>
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span> <span contenteditable="true">+0</span></td>
															<td>10</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
										<div class="skills-box">
											<div class="section-title"><strong>Skills</strong></div>
											<div class="box-field">
												<table class="ui-sortable" contenteditable="true">
													<tbody>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Acrobatics"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/3-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/3/tooltip-json">Acrobatics</a>
															</td>
															<td>Dex</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Animal Handling"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/11-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/11/tooltip-json">Animal
																	Handling</a></td>
															<td>Wis</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Arcana"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/6-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/6/tooltip-json">Arcana</a>
															</td>
															<td>Int</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Athletics"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/2-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/2/tooltip-json">Athletics</a>
															</td>
															<td>Str</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td><span style="letter-spacing: 1px; white-space: nowrap;"> +0</span></td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Deception"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/16-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/16/tooltip-json">Deception</a>
															</td>
															<td>Cha</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td><strong style="letter-spacing: 1px; white-space: nowrap;"> +0</strong></td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#History"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/7-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/7/tooltip-json">History</a>
															</td>
															<td>Int</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Insight"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/12-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/12/tooltip-json">Insight</a>
															</td>
															<td>Wis</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Intimidation"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/17-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/17/tooltip-json">Intimidation</a>
															</td>
															<td>Cha</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td><strong style="letter-spacing: 1px; white-space: nowrap;"> +0</strong></td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Investigation"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/8-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/8/tooltip-json">Investigation</a>
															</td>
															<td>Int</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Medicine"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/13-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/13/tooltip-json">Medicine</a>
															</td>
															<td>Wis</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Nature"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/9-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/9/tooltip-json">Nature</a>
															</td>
															<td>Int</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Perception"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/14-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/14/tooltip-json">Perception</a>
															</td>
															<td>Wis</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td><strong style="letter-spacing: 1px; white-space: nowrap;"> +0</strong></td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Performance"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/18-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/18/tooltip-json">Performance</a>
															</td>
															<td>Cha</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Persuasion"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/19-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/19/tooltip-json">Persuasion</a>
															</td>
															<td>Cha</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td><strong style="letter-spacing: 1px; white-space: nowrap;"> +0</strong></td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Religion"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/10-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/10/tooltip-json">Religion</a>
															</td>
															<td>Int</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Sleight of Hand"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/4-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/4/tooltip-json">Sleight
																	of Hand</a></td>
															<td>Dex</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Stealth"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/5-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/5/tooltip-json">Stealth</a>
															</td>
															<td>Dex</td>
														</tr>
														<tr draggable="false">
															<td><span class="prof-checkbox" data-state="0"><svg name="preventRemove"
																		class="prof-icon">
																		<circle cx="9" cy="9" r="6" class="base-circle"></circle>
																		<path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path>
																		<circle cx="9" cy="9" r="6" class="full-fill"></circle>
																		<circle cx="9" cy="9" r="8" class="ring-stroke"></circle>
																	</svg></span></td>
															<td>+0</td>
															<td><a class="tooltip-hover skill-tooltip" style="display: inline-block;"
																	contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/using-ability-scores#Survival"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/skills/15-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/skills/15/tooltip-json">Survival</a>
															</td>
															<td>Wis</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
										<div class="container-block">
											<div class="section-title">Magic Item Attunement (3 Slots Available)</div>
											<div class="box-field" contenteditable="true">
												<div style="margin-bottom: 2px;"><input type="checkbox" /></div>
												<div style="margin-bottom: 2px;"><input type="checkbox" /></div>
												<div><input type="checkbox" /></div>
											</div>
										</div>
										<div class="container-block">
											<div class="section-title">Additional Features &amp; Traits</div>
											<div class="box-field" contenteditable="true">
												<div>Armor</div>
												<div>&bull; Light Armor, Medium Armor, Shields</div>
												<div>Weapons</div>
												<div>&bull; Martial Weapons, Simple Weapons</div>
												<div>Tools</div>
												<div>&bull;</div>
												<div><strong>Languages</strong></div>
												<div>&bull; Common</div>
											</div>
										</div>
									</div>
									<div class="col" style="flex: 3;">
										<div class="hp-box">
											<div class="hp-row hp-input">
												<div class="col"><span class="label">Current Hit Points</span>
													<div class="box-field" contenteditable="true">10</div>
												</div>
												<div class="col"><span class="label">Maximum Hit Points</span>
													<div class="box-field" contenteditable="true">10</div>
												</div>
												<div class="col"><span class="label"><a class="tooltip-hover condition-tooltip"
															style="display: inline-block;" contenteditable="false"
															href="https://www.dndbeyond.com/compendium/rules/basic-rules/combat#Temporary Hit Points"
															target="_blank" data-tooltip-href="//www.dndbeyond.com/rules/76-tooltip"
															data-tooltip-json-href="//www.dndbeyond.com/conditions/76/tooltip-json">Temporary
															Hit Points</a></span>
													<div class="box-field" contenteditable="true">&nbsp;</div>
												</div>
											</div>
											<div class="hp-row">
												<div class="col">
													<div class="hp-subgrid">
														<div><span class="label"><a class="tooltip-hover condition-tooltip"
																	style="display: inline-block;" contenteditable="false"
																	href="https://www.dndbeyond.com/compendium/rules/basic-rules/combat#Hit Dice"
																	target="_blank" data-tooltip-href="//www.dndbeyond.com/rules/39-tooltip"
																	data-tooltip-json-href="//www.dndbeyond.com/conditions/39/tooltip-json">Hit
																	Dice</a></span>
															<div class="box-field" contenteditable="true"><input type="checkbox" /> 1d8+0</div>
														</div>
														<div><span class="label">Defenses</span>
															<div class="box-field" contenteditable="true">&nbsp;</div>
														</div>
														<div><span class="label">Conditions</span>
															<div class="box-field" contenteditable="true">&nbsp;</div>
														</div>
														<div><span class="label">Death Saves</span>
															<div class="box-field" contenteditable="true">&nbsp;</div>
														</div>
													</div>
												</div>
											</div>
										</div>
										<div class="container-block">
											<div class="section-title">Attacks &amp; Spellcasting</div>
											<div class="attacks-field"><br />
												<table class="ui-sortable" contenteditable="true">
													<thead>
														<tr>
															<th>Weapon/ability</th>
															<th>Attack/Save</th>
															<th>Damage</th>
															<th>Notes</th>
														</tr>
													</thead>
													<tbody>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
															<td contenteditable="true">&nbsp;</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
									</div>
									<div class="col" style="flex: 3;">
										<div class="container-block">
											<div class="section-title">Spellcasting Notes / Summary</div>
											<div class="box-field" contenteditable="true">
												<div><em><strong>Spellcasting.</strong></em> Spell save DC 10, +0 to hit with spell attacks
												</div>
												<div><br/><strong>Cantrips (at will):</strong><br/><br/><span class="add-input slots"
														data-number="2" data-spell="1st level"><strong>1st level (2
															slots):</strong></span><br/><br/></div>
											</div>
										</div>
										<div class="container-block">
											<div class="section-title">Features &amp; Traits</div>
											<div class="box-field" contenteditable="true">
												<table class="ui-sortable">
													<tbody class="ui-sortable">
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
									</div>
									<div class="col" style="flex: 1;">
										<div class="container-block equipment-block">
											<div class="section-title">Spell Components</div>
											<div class="equipment-field" contenteditable="true">
												<table class="ui-sortable">
													<thead>
														<tr>
															<th>Name</th>
															<th>Weight</th>
															<th>Qty</th>
															<th>Cost (gp)</th>
															<th>Notes</th>
														</tr>
													</thead>
													<tbody>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
										<div class="container-block equipment-block">
											<div class="section-title">Potion Pouch</div>
											<div class="equipment-field" contenteditable="true">
												<table class="ui-sortable">
													<thead>
														<tr>
															<th>Name</th>
															<th>Weight</th>
															<th>Qty</th>
															<th>Cost (gp)</th>
															<th>Notes</th>
														</tr>
													</thead>
													<tbody>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
										<div class="container-block equipment-block">
											<div class="section-title">Consumables / Tools</div>
											<div class="equipment-field" contenteditable="true">
												<table class="ui-sortable">
													<thead>
														<tr>
															<th>Name</th>
															<th>Weight</th>
															<th>Qty</th>
															<th>Cost (gp)</th>
															<th>Notes</th>
														</tr>
													</thead>
													<tbody>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
										<div class="container-block">
											<div class="section-title">Treasure &amp; Currency</div>
											<div class="currency-container">
												<div class="coin-slot">CP:
													<div class="coin-input" contenteditable="true">&nbsp;</div>
												</div>
												<div class="coin-slot">SP:
													<div class="coin-input" contenteditable="true">&nbsp;</div>
												</div>
												<div class="coin-slot">EP:
													<div class="coin-input" contenteditable="true">&nbsp;</div>
												</div>
												<div class="coin-slot">GP:
													<div class="coin-input" contenteditable="true">&nbsp;</div>
												</div>
												<div class="coin-slot">PP:
													<div class="coin-input" contenteditable="true">&nbsp;</div>
												</div>
											</div>
											<div class="box-field" contenteditable="true">&nbsp;</div>
										</div>
										<div class="container-block equipment-block">
											<div class="section-title">Equipment</div>
											<div class="equipment-field" contenteditable="true">
												<table class="ui-sortable">
													<thead>
														<tr>
															<th>Name</th>
															<th>Weight</th>
															<th>Qty</th>
															<th>Cost (gp)</th>
															<th>Notes</th>
														</tr>
													</thead>
													<tbody>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
														<tr draggable="false">
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
															<td>&nbsp;</td>
														</tr>
													</tbody>
												</table>
											</div>
										</div>
									</div>
								</div>
							</div>
							<div class="dnd-page">
								<div class="page2-grid">
									<div class="col">
										<div class="container-block">
											<div class="section-title">Character Appearance</div>
											<div class="bio-appearance" contenteditable="true">&nbsp;</div>
										</div>
										<div class="container-block">
											<div class="section-title">Character Backstory</div>
											<div class="bio-backstory" contenteditable="true">&nbsp;</div>
										</div>
										<div class="traits-grid">
											<div class="container-block">
												<div class="section-title">Personality Traits</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
											<div class="container-block">
												<div class="section-title">Ideals</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
											<div class="container-block">
												<div class="section-title">Bonds</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
											<div class="container-block">
												<div class="section-title">Flaws</div>
												<div class="box-field" contenteditable="true">&nbsp;</div>
											</div>
										</div>
										<div class="container-block">
											<div class="section-title">Organization &amp; Allies</div>
											<div class="bio-allies" contenteditable="true">&nbsp;</div>
										</div>
									</div>
									<div class="col">
										<div class="notes-block">
											<div class="section-title">Notes</div>
											<div class="box-field" contenteditable="true">&nbsp;</div>
										</div>
									</div>
								</div>
							</div>
							<div class="dnd-page">
								<div class="col">
									<div class="notes-block">
										<div class="section-title">Notes</div>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
								</div>
							</div>
						</div>
					`
				},
				{
					"title": "Fillable Inventory Sheet",
					"description": "Adds a fillable inventory sheet to the note. Has limited edit capabilites for Players.",
					"content": `
					<style id='contentStyles'>${contentStyles}</style>
					<div class="dnd-sheet">
						<div class="dnd-page">
							<div class="col-container">
								<div class="col">
									<div class="container-block">
										<div class="section-title">Treasure &amp; Currency</div>
										<div class="currency-container">
											<div class="coin-slot">CP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">SP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">EP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">GP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
											<div class="coin-slot">PP:
												<div class="coin-input" contenteditable="true">&nbsp;</div>
											</div>
										</div>
										<div class="box-field" contenteditable="true">&nbsp;</div>
									</div>
									<div class="container-block equipment-block">
										<div class="section-title">Equipment</div>
										<div class="equipment-field" contenteditable="true">
											<table>
												<thead>
													<tr>
														<th>Name</th>
														<th>Weight</th>
														<th>Qty</th>
														<th>Cost (gp)</th>
														<th>Notes</th>
													</tr>
												</thead>
												<tbody>
													<tr>
														<td>Cloak of Protection</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Dagger of Venom</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Rope</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Arrows</td>
														<td>&nbsp;</td>
														<td>20</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Rations</td>
														<td>&nbsp;</td>
														<td>10</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>Healer's Kit</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>[track id=healersKit]10[/track] uses remaining</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
													<tr>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
														<td>&nbsp;</td>
													</tr>
												</tbody>
											</table>
										</div>
									</div>
								</div>
							</div>
						</div>
						<div class="dnd-page">
							<div class="col">
								<div class="container-block">
									<div class="section-title">Notes</div>
									<div class="box-field" contenteditable="true">&nbsp;</div>
								</div>
							</div>
						</div>
					</div>
					`
				},
				{
					"title": "Treasure / Loot Table",
					"description": "Add a treasure table with buttons to add to party inventory.",
					"content": `<style id='contentStyles'>${contentStyles}</style>
						<table class="party-item-table" style="width: 100%; border-collapse: collapse;" border="1">
							<thead>
								<tr>
									<th style="padding: 8px; text-align: left;">Quantity</th>
									<th style="padding: 8px; text-align: left;">Item</th>
									<th style="padding: 8px; text-align: left;">Description</th>
									<th style="padding: 8px; text-align: left;">Add to Party Inventory</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">2</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;"><a class="tooltip-hover no-border ignore-abovevtt-formating" href="https://www.dndbeyond.com/magic-items/8960641-potion-of-healing">Potion of Healing</a></td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">1</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">https://www.dndbeyond.com/magic-items/9228343-alchemy-jug</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">1</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">250gp, 1000sp, 3000cp</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;"><strong>&nbsp;Ignored/Emptied for coins</strong></td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">1</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">Fireball Spell Scroll (4th Level)</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">Fireball at 4th level.&nbsp; Cost: 250 Weight: 0.1 Notes: Dex Save DC 15 <span class="ignore-abovevtt-formating">/r 9d6 Fireball:Fire Damage</span></td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
								</tr>
							</tbody>
						</table>	
						<br/>	
					`
				},
				{
					"title": "Item Shop Table",
					"description": "Add a treasure table with buttons to add to party inventory.",
					"content": `<style id='contentStyles'>${contentStyles}</style>
						<table class="party-item-table shop" style="width: 100%; border-collapse: collapse;" border="1">
							<thead>
								<tr>
									<th style="padding: 8px; text-align: left;">Quantity</th>
									<th style="padding: 8px; text-align: left;">Item</th>
									<th style="padding: 8px; text-align: left;">Description</th>
									<th style="padding: 8px; text-align: left;">Cost</th>
									<th style="padding: 8px; text-align: left;">Add to Party Inventory</th>
								</tr>
							</thead>
							<tbody>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">2</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;"><a class="tooltip-hover no-border ignore-abovevtt-formating" href="https://www.dndbeyond.com/magic-items/8960641-potion-of-healing">Potion of Healing</a></td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
									<td class="item-cost-cell" style="padding: 8px; text-align: left;">50gp</td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">Auto Fills</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-cost-cell" style="padding: 8px; text-align: left;"></td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-cost-cell" style="padding: 8px; text-align: left;"></td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-cost-cell" style="padding: 8px; text-align: left;"></td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
								</tr>
								<tr>
									<td class="item-quantity-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-link-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-description-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
									<td class="item-cost-cell" style="padding: 8px; text-align: left;"></td>
									<td class="item-add-cell" style="padding: 8px; text-align: left;">&nbsp;</td>
								</tr>
							</tbody>
						</table>	
						<br/>	
					`
				},
			],
		  	table_grid: false,
			toolbar: 'undo styleselect template | horizontalrules | bold italic underline strikethrough | alignleft aligncenter alignright justify | outdent indent | bullist numlist custom-check | fontsizeinput forecolor backcolor | link unlink | image media filePickers table tableCustom | code',
			image_class_list: [
				{title: 'Magnify', value: 'magnify'},
			],
			external_plugins: {
				'image': "/content/1-0-1688-0/js/tinymce/tiny_mce/plugins/image/plugin.min.js",
			},
			link_class_list: [
			   {title: 'External Link', value: 'ext_link no-border ignore-abovevtt-formating'},
			   {title: 'DDB Tooltip Link (Spells, Monsters, Magic Items, Source)', value: 'tooltip-hover no-border ignore-abovevtt-formating'}
			],
			valid_children : '+body[style]',
			extended_valid_elements: 'svg[name|xmlns|viewBox|width|height|class|fill|stroke],path[d|fill|stroke|stroke-width|class],g[class|fill|stroke|class],circle[cx|cy|r|fill|stroke|class],rect[x|y|width|height|fill|stroke|class],polygon[points|fill|stroke|class]',
			setup: function (editor) { 
				self.bindTinyMceSuggestionEvents(editor);
				self.bindTinyMceTableRowButtons(editor);
				self.bindTinyMceDndSheetBlockEvents(editor);
				editor.on('PreInit', function() {
					const iframeWin = editor.getWin();
					if (iframeWin && iframeWin.addEventListener) {
						const origAdd = iframeWin.addEventListener;
						iframeWin.addEventListener = function(type, listener, options) {
							if (type === 'unload') {
								return origAdd.call(this, 'pagehide', listener, options);
							}
							return origAdd.call(this, type, listener, options);
						};
					}
				});
				editor.on('keydown', function (e) {
					if (e.key === 'PageUp' || e.key === 'PageDown') {
						e.preventDefault();
						e.stopPropagation();
						const container = $(editor.getContainer()).closest('.note, .ui-dialog-content')
						const height = container.height() - 80;
						container[0].scrollBy({
							top: e.key === 'PageUp' ? -height : height,
							left: 0,
							behavior: "smooth",
						});
					}
				});
				editor.addButton('fontsizeinput', {
					type: 'container',
					html: '<input type="number" id="mce-custom-font-size" style="width: 40px;height: 16px;text-align:right;padding: 4px 1px;" placeholder="px"> px',
					onPostRender: function() {
						let input = document.getElementById('mce-custom-font-size');
						input.addEventListener('change', function(e) {
							let size = this.value;
							if (size) {
								editor.execCommand('FontSize', false, size + 'px');
							}
						});
						input.addEventListener('keypress', function(e) {
							if(e.key === 'Enter') {
								e.preventDefault();
								this.blur();
							}
						});
					}
				});
				editor.on("keydown", function (e) {
					if (e.which == "13" || e.keyCode == "13") {
						
						if(!e.shiftKey){
							const currentNode = editor.selection.getNode();
							/* Do no copy elements can be 0 size when pasted from elsewhere and can lead to enter not adding a line. Insert <p> element instead.
							   We also want to run default behaviour on empty lines so it breaks out of containers.*/
							const doNotCopyElement = ['DIV', 'BLOCKQUOTE'];
							const skipInsertP = !doNotCopyElement.includes(currentNode.tagName) || 
												currentNode.textContent.trim() == ""

							if (skipInsertP)
								return;
							e.preventDefault();

							editor.insertContent('<p id="temp_new_p"></p>')
							
							
							setTimeout(() => {
								let newP = editor.dom.get('temp_new_p');
								if (newP) {
									editor.focus();
									editor.selection.setCursorLocation(newP, 0);
									editor.dom.setAttrib(newP, 'id', null);
								}
							}, 0)
							
						}
						
					}
				});
				editor.on('click', function (e) {
					const target = $(e.target).closest('.prof-checkbox');
					if (target.length>0) {
						e.preventDefault();
						const currentState = parseInt(target.attr('data-state'));
						const newState = (currentState + 1) % 4;
						target.attr('data-state', newState);
					}
				});
				editor.addButton('horizontalrules', {
					type: 'splitbutton',
					text: '',
					icon: 'hr',
					tooltip: 'Horizontal Rules',
					menu: [
						{			     
						icon: 'hr',
						text: 'Statblock Seperator',
						onclick: (e) => {e.preventDefault(); e.stopPropagation(); editor.insertContent(`<img class="mon-stat-block__separator-img" alt="" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg"/>`)},
					
						},
						{
						icon: 'hr',
						text: 'Horizontal Rule',
						onclick: (e) => {e.preventDefault(); e.stopPropagation(); editor.insertContent(`<hr>`)},
						}
					],
					onclick: (e) => {e.preventDefault(); e.stopPropagation(); editor.insertContent(`<img class="mon-stat-block__separator-img" alt="" src="https://www.dndbeyond.com/file-attachments/0/579/stat-block-header-bar.svg"/>`)},
				});
				editor.addButton('custom-check', {
					type: 'splitbutton',
					text: '',
					icon: 'custom-checkbox',
					image: `data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 width=%2224%22 height=%2224%22><path d=%22M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z%22/></svg>`,
					tooltip: 'Add Checkbox',
					menu: [
						{
							text: "Checkbox",
							onclick: (e) => { 
								e.preventDefault();
								e.stopPropagation(); 
								editor.insertContent(`<input type='checkbox'/>`);
							}
						},
						{
							text: "Proficiency Checkbox",
							onclick: (e) => { 
								e.preventDefault();
								e.stopPropagation(); 
								editor.insertContent(`<span data-state="0" class="prof-checkbox"><svg name="preventRemove" class="prof-icon"> <circle cx="9" cy="9" r="6" class="base-circle"></circle> <path d="M 9 3 A 3 3 0 0 0 9 15 Z" class="half-fill"></path> <circle cx="9" cy="9" r="6" class="full-fill"></circle> <circle cx="9" cy="9" r="8" class="ring-stroke"></circle> </svg></span>`);
							}
						},
					],
					onclick: (e) => {e.preventDefault(); e.stopPropagation(); editor.insertContent(`<input type='checkbox'/>`)},
				});
				editor.addButton('filePickers', {
					type: 'splitbutton',
					text: '',
					icon: 'upload',
					tooltip: 'Upload/Select File From File Picker',
					menu: [
						{
							text: "Azmoria's AboveVTT File Picker",
							onclick: (e) => { 
								e.preventDefault();
								e.stopPropagation(); 
								launchFilePicker(async function (files) {
									try {
										for (let i = 0; i < files.length; i++) {
											const fileType = files[i].type;
											const link = files[i].link;

											if (fileType === avttFilePickerTypes.IMAGE) {
												tinymce.activeEditor.insertContent(`<img class="magnify" alt="" data-src="${link}" />`);
											} else if (fileType === avttFilePickerTypes.VIDEO) {
												tinymce.activeEditor.insertContent(`<video controls="controls" width="100%" height="auto"><source src="${link}" /></video>`);
											} else if (fileType === avttFilePickerTypes.AUDIO) {
												tinymce.activeEditor.insertContent(`<audio controls src="${link}"></audio>`);
											} else {
												tinymce.activeEditor.insertContent(`<iframe width='100%' height='400' src='${window.EXTENSION_PATH}iframe.html?src=${link.replace(/'/g, '%27')}'
												allowfullscreen
												webkitallowfullscreen
												mozallowfullscreen></iframe>`);
											}
										}
									} catch (error) {
										console.error("Failed to import from AVTT File Picker selection", error);
										alert(error?.message || "Failed to import selection from AVTT. See console for details.");
									} finally {
										$('body>.import-loading-indicator').remove();
									}
								}, undefined,
								async function (files) {
									try {
										for (let i = 0; i < files.length; i++) {
											const link = files[i].link;
											tinymce.activeEditor.insertContent(`<span class="journal-site-embed">${link}</span>`);
										}
									}
									catch (error) {
										console.error("Failed to import from AVTT File Picker selection", error);
										alert(error?.message || "Failed to import selection from AVTT. See console for details.");
									} finally {
										$('body>.import-loading-indicator').remove();
									}
								});
							},
						},
						{
							text: "Dropbox - Insert Image/Video/Audio",
							onclick: (e) => {
								e.preventDefault();
								e.stopPropagation();
								const dropboxOptions = dropBoxOptions(function (links) {
									for (let i = 0; i < links.length; i++) {
										const link = parse_img(links[i].link);
										const extension = links[i].link.split('?')[0].match(/.*\.(.*)?$/i)?.[1];
										if (allowedImageTypes.includes(extension)) {
											tinymce.activeEditor.insertContent(`<img class="magnify" alt="" src='${link}' />`);
										} else if (allowedVideoTypes.includes(extension)) {
											tinymce.activeEditor.insertContent(`<video controls="controls" width="100%" height="auto"><source src="${link}"/></video>`);
										} else if (allowedAudioTypes.includes(extension)) {
											tinymce.activeEditor.insertContent(`<audio controls src="${link}"></audio>`);
										}
									}
								}, true, ['images','video','audio'], false);
								Dropbox.choose(dropboxOptions)
							},
						},
						{
							text: "Dropbox - Site Embed",
							onclick: (e) => {
								e.preventDefault();
								e.stopPropagation();
								const dropboxOptions = dropBoxOptions(function (links) {
									for (let i = 0; i < links.length; i++) {
										const link = links[i].link;
										tinymce.activeEditor.insertContent(`<span class="journal-site-embed">${link}</span>`);
									}
								}, false, ['images', 'video', 'audio', 'document', 'text'], false);
								Dropbox.choose(dropboxOptions)
							},
						},
						{
							text: "OneDrive - Insert Image",
							onclick: (e) => {
								e.preventDefault();
								e.stopPropagation();
								launchPicker(e, function (links) {
									for (let i = 0; i < links.length; i++) {
										const link = parse_img(links[i].link);
										tinymce.activeEditor.insertContent(`<img class="magnify" alt="" src='${link}' />`);
									}
								}, 'multiple', ['photo', '.webp']);
							},
						},
						{
							text: "OneDrive - Site Embed",
							onclick: (e) => {
								e.preventDefault();
								e.stopPropagation();
								launchPicker(e, function (links) {
									for (let i = 0; i < links.length; i++) {
										const link = links[i].link;
										tinymce.activeEditor.insertContent(`<span class="journal-site-embed">${link}</span>`);
									}
								}, 'single', ['files']);
							},
						}
					],
					onclick: (e) => { 
						e.preventDefault();
						e.stopPropagation();
						launchFilePicker(async function (files) {
							try {
								for (let i = 0; i < files.length; i++) {
									const fileType = files[i].type;
									const link = files[i].link;

									if (fileType === avttFilePickerTypes.IMAGE) {
										tinymce.activeEditor.insertContent(`<img class="magnify" alt="" data-src="${link}" />`);
									} else if (fileType === avttFilePickerTypes.VIDEO) {
										tinymce.activeEditor.insertContent(`<video controls="controls" width="100%" height="auto"><source src="${link}" /></video>`);
									} else if (fileType === avttFilePickerTypes.AUDIO) {
										tinymce.activeEditor.insertContent(`<audio controls src="${link}"></audio>`);
									} else {
										tinymce.activeEditor.insertContent(`<iframe width='100%' height='400' src='${window.EXTENSION_PATH}iframe.html?src=${link.replace(/'/g, '%27')}'
												allowfullscreen
												webkitallowfullscreen
												mozallowfullscreen></iframe>`);
									}
								}
							} catch (error) {
								console.error("Failed to import from AVTT File Picker selection", error);
								alert(error?.message || "Failed to import selection from AVTT. See console for details.");
							} finally {
								$('body>.import-loading-indicator').remove();
							}
						}, undefined,
							async function (files) {
								try {
									for (let i = 0; i < files.length; i++) {
										const link = files[i].link;
										tinymce.activeEditor.insertContent(`<span class="journal-site-embed">${link}</span>`);
									}
								}
								catch (error) {
									console.error("Failed to import from AVTT File Picker selection", error);
									alert(error?.message || "Failed to import selection from AVTT. See console for details.");
								} finally {
									$('body>.import-loading-indicator').remove();
								}
							});
						},
				});
				editor.addCommand('setAvttImageSrc', function (e) {
					const body = e.target.contentDocument?.body != undefined ? $(e.target.contentDocument.body) : $(e.target);
					const avttImages = body.find('img[data-src*="above-bucket-not-a-url"]:not([src^="above-bucket-not-a-url"])');
					avttImages.each(async (index, image) => {
						const src = await getAvttStorageUrl(image.getAttribute('data-src'), true);
						image.src = src;
					})
					const avttImages2 = body.find('img[src^="above-bucket-not-a-url"]');
					avttImages2.each(async (index, image) => {
						const origSrc = image.getAttribute('src');
						const src = await getAvttStorageUrl(origSrc, true);
						image.setAttribute('data-src', origSrc)
						image.src = src;
					})

					if (editor.isDirty()) {
						debounceNoteSave(e, editor);
					}
				});
				editor.on('init', function (e) {
					const body = $(e.target.contentDocument.body);
					const $root = $(':root');
					const backgroundColor =  $root.css('--background-color'); // support azmoria's dark mode without requiring inverse filters
					const fontColor =  $root.css('--font-color');

					if(backgroundColor && fontColor){
						body.css({
							background: backgroundColor,
							color: fontColor,
							'--font-color': fontColor,
							'--background-color': backgroundColor,
							'--pc-template-bg-color': $root.css('--pc-template-bg-color') ?? '',
							'--pc-template-sheet-bg': $root.css('--pc-template-sheet-bg') ?? '',
							'--pc-template-text-color': $root.css('--pc-template-text-color') ?? '',
							'--pc-template-text-muted': $root.css('--pc-template-text-muted') ?? '',
							'--pc-template-border-color': $root.css('--pc-template-border-color') ?? '',
							'--pc-template-border-light': $root.css('--pc-template-border-light') ?? '',
							'--pc-template-box-bg': $root.css('--pc-template-box-bg') ?? '',
							'--pc-template-header-bg': $root.css('--pc-template-header-bg') ?? '',
							'--pc-template-table-stripe': $root.css('--pc-template-table-stripe') ?? '',
							'--pc-template-section-bg': $root.css('--pc-template-section-bg') ?? '',
							'--pc-template-section-text': $root.css('--pc-template-section-text') ?? ''
						});
					}
					editor.getBody().addEventListener('change', function (e) {
						if (e.target && e.target.nodeName === 'INPUT' && e.target.type === 'checkbox') {				
							if (e.target.checked) {
								e.target.setAttribute('checked', 'checked');
							} else {
								e.target.removeAttribute('checked');
							}
							editor.nodeChanged();
						}
					});
					editor.execCommand('setAvttImageSrc', e);
				});
				editor.on('NodeChange', async function (e) {
					const currentFontSize = editor.dom.getStyle(e.element, 'font-size', true);
					if (currentFontSize) {
						$("#mce-custom-font-size").val(parseInt(currentFontSize));
					}
					// When an image is inserted into the editor
				    if (e.element.tagName === "IMG") { 
				    	let url = e.element.getAttribute('src');
				    	if (url.startsWith("https://drive.google.com") && url.indexOf("uc?id=") < 0) {
		                    const parsed = 'https://drive.google.com/uc?id=' + url.split('/')[5];
		                    url = parsed;
		                }
		                else if(url.includes('dropbox.com')){       
		                    const splitUrl = url.split('dropbox.com');
		                    const parsed = `https://dl.dropboxusercontent.com${splitUrl[splitUrl.length-1]}`
		                    url = parsed;
		                }
						else if (url.includes('above-bucket-not-a-url')) {
							const splitUrl = url.match(/above-bucket-not-a-url.*$/gi)?.[0];
							e.element.setAttribute("data-src", splitUrl);
							url = await getAvttStorageUrl(splitUrl, true);	
						}
				        e.element.setAttribute("src", await getGoogleDriveAPILink(url));
				        return; 
				    }

				    return;
				});					
				editor.on('change keyup', async function(e){
					editor.execCommand('setAvttImageSrc', e);
				});
			},
			relative_urls : false,
			remove_script_host : false,
			convert_urls : true,
			media_alt_source: false,
			media_poster: false,
			statusbar: false,
			content_style: contentStyles,
			save_onsavecallback: function(e) {
				// @todo !IMPORTANT grab the id somewhere from the form, so that you can use this safely
				let note_id = $(this.getElement()).attr('data-note-id');
				let parser = new DOMParser();
				let html = parser.parseFromString(tinymce.activeEditor.getContent(), 'text/html');
				const body = $(html).find('body')// we do this to get rid of style tags used in templates that aren't needed to be stored - it was causing notes to be too large from message size limits
				const avttImages = body.find('img[data-src*="above-bucket-not-a-url"]');
				const customStatName = body.find('.custom-stat.custom-name');
				const customStatImage = body.find('.custom-stat.custom-image');
				if(listItem !== undefined && customization !== undefined && (customStatName.length > 0 || customStatImage.length > 0)){
					if(customStatName.length > 0 && (listItem.type == ItemType.PC || listItem.type == ItemType.MyToken)){
						const newName = customStatName.text();
						customization.tokenOptions.name = newName;
						listItem.name = newName;
					} 
					if(customStatImage.length > 0){
						const image = customStatImage.find('img');
						let newImageSrc = '';
						if(image.length > 0){
							newImageSrc = image.attr('src');
						} else{
							newImageSrc = customStatImage.text();
						}
						window.currentAddImageUrl(newImageSrc);
						customization.tokenOptions.defaultImage = newImageSrc;
						listItem.image = newImageSrc;
					}
					persist_token_customization(customization);
					redraw_token_list($('[name="token-search"]').val() ?? '');
				}
				avttImages.attr('src', '');
				avttImages.attr('href', '');
				self.notes[note_id].text = basic_sanitize_html(body.html()); 
				self.notes[note_id].plain = tinymce.activeEditor.getContent({ format: 'text' });
				self.notes[note_id].statBlock = statBlock;
				self.persist();
				if(statBlock){
					const row = $(`#tokens-panel .sidebar-list-item-row[data-id='${note_id}']`);
					const subtitle = row.find('.sidebar-list-item-row-details-subtitle');
					subtitle.find('.challenge-rating').remove();
					const statBlock = $(`<div>${self.notes[note_id].text}</div>`)
					const cr = window.JOURNAL.getCustomCR(statBlock);
					subtitle.prepend(`<div class="subtitle-attibute challenge-rating"><span class="plain-text">CR</span>${cr}</div>`)
				}
			
				const dmScreenPageOpen = $('#dmScreenCustomBlock');
				if(dmScreenPageOpen.length > 0){
					const openNoteId = dmScreenPageOpen.attr('data-note-id');
					if(openNoteId == note_id){
						$(`.dmScreenCustomDropdownItem[data-id='${note_id}']`).trigger('click');
					}
				}
				if(note_id in window.TOKEN_OBJECTS){
					window.TOKEN_OBJECTS[note_id].place(); // trigger display of the "note" condition
				}
				if(self.notes[note_id].player){
					window.MB.sendMessage('custom/myVTT/note',{
						id: note_id,
						note:self.notes[note_id]
					});
				}
				
			}
		});
		note.parent().css('height', '600px');		
		note.dialog("option", "position", { my: "center center", at: "center center", of: window });
	}
}


function tinyWrapper(){

}
function init_journal(gameid){
	
	["/content/1-0-1688-0/js/tinymce/tiny_mce/tinymce.min.js"].forEach(function(value) {
		let s = document.createElement('script');
		s.src = value;
		(document.head || document.documentElement).appendChild(s);
	});

	["https://www.dndbeyond.com/content/1-0-1697-0/js/tinymce/custom_skin/skin.min.css"].forEach(function(value){
		let l = document.createElement('link');
		
		l.href = value;
		l.rel = "stylesheet";
		(document.head || document.documentElement).appendChild(l);
	});
	
	
	
	window.JOURNAL=new JournalManager(gameid);	
	
}
 
function render_source_chapter_in_iframe(url) {
	url = url.replace('https://dndbeyond', 'https://www.dndbeyond');
	const sourceChapter = url.startsWith('https://www.dndbeyond.com/sources/') || url.startsWith('/sources/');
	const compendiumChapter = url.startsWith('https://www.dndbeyond.com/compendium/') || url.startsWith('/compendium/');
	const attachmentChapter = url.startsWith('https://www.dndbeyond.com/attachments/') || url.startsWith('/attachments/');
	const rulesChapter = url.startsWith('https://www.dndbeyond.com/magic-items') || url.startsWith('https://www.dndbeyond.com/feats') || url.startsWith('https://www.dndbeyond.com/spells');
	const searchChapter = url.match(/^https:\/\/www.dndbeyond.com(\/[^\/]+)?\/search/gi);
	if (typeof url !== "string" || (!searchChapter && !sourceChapter && !compendiumChapter && !attachmentChapter && !rulesChapter)) {
		console.error(`render_source_chapter_in_iframe was given an invalid url`, url);
		showError(new Error(`Unable to render a DDB chapter. This url does not appear to be a valid DDB chapter ${url}`));
	}
	if(rulesChapter == true){
		if(url.includes('?')){
			url = `${url}&filter-partnered-content=t`
		}
		else{
			url = `${url}?filter-partnered-content=t`
		}
	}
	
	const chapterHash = url.split("#")?.[1];
	const iframeId = 'sourceChapterIframe';
	const containerId = `${iframeId}_resizeDrag`;
	const container = find_or_create_generic_draggable_window(containerId, 'Source Book', true, true, `#${iframeId}`);
	frame_z_index_when_click(container);
	let iframe = $(`#${iframeId}`);
	if (iframe.length > 0) {


		if (chapterHash) {
			iframe.attr("data-chapter-hash", chapterHash);
		} else {
			iframe.attr("data-chapter-hash", '');
		}

		iframe.attr('src', url);
		return;

	} else {
		iframe = $(`<iframe id=${iframeId}>`);
		if (chapterHash) {
			iframe.attr("data-chapter-hash", chapterHash);
		} else {
			iframe.attr("data-chapter-hash", '');
		}
		iframe.css({
			"display": "block",
			"width": "100%",
			"height": "calc(100% - 15px)",
			"position": "absolute",
			"top": "15px",
			"left": "0"
		});
		container.append(iframe);
	}

	iframe.on("load", function(event) {
		noisy_log(`render_source_chapter_in_iframe is loading ${this.src}`, $(event.target), this);
		if (!this.src) {
			// it was just created. no need to do anything until it actually loads something
			return;
		}
		$(event.target).contents().find("body[class*='marketplace']").replaceWith($("<div id='noAccessToContent' style='height: 100%;text-align: center;width: 100%;padding: 10px;font-weight: bold;color: #944;'>You do not have access to this content on DndBeyond.</div>"));
		const iframeContents = $(event.target).contents();

		iframeContents.find("head").append(`
			<style id='ddbSourceStyles'>
				#mega-menu-target, 
				.ad-container, 
				#site > footer, 
				.site-bar,
				[class*="layout_overflowContainer"]>:is(header, footer) {
					display: none !important;
				}
				
			</style>
		`)

		

		const hash = $(event.target).attr('data-chapter-hash');
		if (hash) {

			const headerId = `#${hash}`;
			const sectionHeader = iframeContents.find(headerId);
			const tagName = sectionHeader.prop("tagName");
			let boundaryTags = [];
			// we are explicitly allowing everything to fall through to the next statement
			// because we want everything that matches tagName and above
			// for example, if tagName is H3, we want our boundaryTags to include H3, H2, and H1
			switch (tagName) {
				case "H6": boundaryTags.push("H6");
				case "H5": boundaryTags.push("H5");
				case "H4": boundaryTags.push("H4");
				case "H3": boundaryTags.push("H3");
				case "H2": boundaryTags.push("H2");
				case "H1": boundaryTags.push("H1");
			}

			sectionHeader.prevAll().remove();
			boundaryTags.forEach((tag, idx) => {
				const nextHeader = sectionHeader.nextAll(`${tag}:first`);
				nextHeader.nextAll().remove();
				nextHeader.remove();
			});
			iframeContents.find("#content .secondary-content").hide();
			iframeContents.find("article .p-article-header").hide();
			iframeContents.find("body").css('background', '#f9f9f9 url(../images/background_texture.png) repeat');
		}

		setTimeout(()=>{
			
			const iframeContentContainer = iframeContents.find('#content.main.content-container>section.primary-content');
			if(iframeContentContainer.length > 0){
				add_journal_roll_buttons(iframeContentContainer);
				window.JOURNAL.add_journal_tooltip_targets(iframeContentContainer);
				add_stat_block_hover(iframeContentContainer);
			}
			if(this.src.includes('dndbeyond.com/sources')){
				const urlSrc = this.src;
				const headers = iframeContents.find(':is(h1, h2, h3, h4, h5, h6)[id]');
				for(let header of headers){
					const curr = $(header);
					const addNote = $('<span class="material-symbols-outlined add-token-note" style="z-index: 1000; position: relative; cursor: pointer;">add_notes</span>');
					const title = curr.text().trim();
					const tokenId = uuid();
					const options = {id: tokenId, name:title};
					const anchorTag = curr.attr('id');
					addNote.off('pointerup.droptoken').on('pointerup.droptoken',function(event){
						let number = null;
						const startMatch = title.match(/^(?:\p{L}+)?(\d{1,2})\b/u);
						if (startMatch) {
							number = startMatch[1];
						} else{
							const endMatch = title.match(/(?:\p{L}+)?(\d{1,2})[^\p{L}]*$/u);
							if (endMatch) {
								number = endMatch[1];
							}
						}
						
						const findId = number 
							? `_AboveVTT_Tokens_Numbers_${number.length>1 ? number : `0${number}`}` 
							: "_AboveVTT_Tokens_Letters_____Exclamation_Mark";
						const listItem = window.tokenListItems.find(d=> d.id == findId);
						window.JOURNAL.notes[tokenId] = {
							title: title,
							text: `<p><span class="journal-ddb-section-embed">${urlSrc.split('?')[0]}#${anchorTag}</span></p>`,
							plain: '',
							player: true
						}
						window.JOURNAL.persist();
						create_and_place_token(listItem, event.shiftKey, undefined, undefined, undefined, undefined, title, undefined, options);
					})
					curr.append(addNote);
				}
			}
			iframeContents.find('#content.main.content-container>section.secondary-content .sidebar-menu~.sidebar-menu').remove();
			$('.lightbox, .lightboxOverlay').remove(); //if added to main window remove
			$('.lightbox ~ .lightbox, .lightboxOverlay ~ .lightboxOverlay', iframeContents).remove(); //if doubled up in iframe remove
			$('.p-article-content>.nav-select ~ .nav-select', iframeContents).remove(); 
			
			window.JOURNAL.block_send_to_buttons(iframeContentContainer);
		}, 2000)

		iframeContents.find("head").append('<link rel="stylesheet" href="https://fonts.googleapis.com/icon?family=Material+Icons"></link>');
		iframeContents.find("head").append('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200" />');

		iframeContents.find("body").append($(`<style id='ddbSourceStyles'>
		body, html body.responsive-enabled{
			background: var(--theme-page-bg-color,#f9f9f9) !important;
			background-position: center 0px !important;
		}
		#site-main header.main[role="banner"]{
			display:none;
		}
		button.avtt-roll-button:has(button.avtt-roll-button) {
			border:0 !important;
			margin: 0px !important;
			padding: 0px !important;
		}
		.tooltip-hover.loading-tooltip:hover:after {
			position  : fixed;
			left: var(--cursor-offsetX);
			top: var(--cursor-offsetY);
			z-index   : 1000000;
			width     : 20px;
			height    : 20px;
			background: url(https://dndbeyond.com/content/1-0-3132-0/skins/waterdeep/images/character-sheet/loading-ring.svg) no-repeat;
			background-size: contain;
			content: '';
		}
		svg.ritual-icon-svg {
			width: 10px;
			height: auto;
			margin-left:3px;
			vertical-align:middle;
		}
		button.avtt-roll-button,
		.avtt-ability-roll-button{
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
			padding: 0px 0px;
		}
		button.avtt-roll-button:has(button.avtt-roll-button) {
			border:0 !important;
			margin: 0px !important;
			padding: 0px !important;
		}

		.ddbc-snippet p.above-vtt-visited button.avtt-roll-button{
			font-size:unset;
			font-weight:unset;
		}

		.block-send-to-game-log {
			position: absolute;
			display: flex;
			border-radius: 5px;
			border: none;
			outline: none !important;
			align-items: center;
			padding: 0px;
			margin: 0px;
			background: #eee;
			opacity: 0.5;
			right: 4px;
			top: 4px;
			cursor: pointer;
		}

		.block-send-to-game-log:hover {
			background-color: #888;
			opacity: 1;    
		}

		/*todo: not sure what this style is for?*/
		td button.block-send-to-game-log {
			position: absolute;
			display: flex;
			float: unset;
			top:50%;
			right: 2px;
			transform: translate(0px, -50%);
		}
		/*size of send-to button*/
		td button.block-send-to-game-log span{
			font-size:18px !important;
		}
		/*size of send-to button when in table*/
		td > button.block-send-to-game-log > span {
			font-size:12px !important;
		}
		.text--quote-box ~ .block-send-to-game-log{
			right:25px;
			top:-8px
		}
		.rules-text ~ .block-send-to-game-log{
			right:5px;
			top: 15px
		}
					
		.js-popup-options {
			margin: 2px;
		}
		.js-popup-option {
			width: 100%;
			display: inline-flex;
			align-items: center;
			border: 1px;
			flex-wrap: wrap;
			font-family: Roboto Condensed,Roboto,Helvetica,sans-serif;
			cursor: pointer;
			color: #838383;
			line-height: 1;
			font-weight: 700;
			font-size: 12px;
			gap: 4px;    
			text-transform: uppercase;
			background-color: #f2f2f2;
			border-radius: 3px;
			padding: 5px 7px;
			margin: 1px;
			white-space: nowrap;
			background-image: unset;
		}
		.js-popup-decoration {
			width: 100%;
			display: block;
			font-family: Roboto Condensed,Roboto,Helvetica,sans-serif;
			color: black; 
			font-weight: bold;
			font-size: 12px;
			text-transform: uppercase;
			background-color: #f2f2f2;
			margin: 1px;
			white-space: nowrap;
			background-image: unset;
			text-align: center;
			padding: 0;
			border: 0;
			border-top: 1px solid #ccc;
		}
		.js-popup {
			padding: 0;
			z-index: 10000000;
			position: absolute;
			width: fit-content;
			height: fit-content;
			margin: 0;
			border: none;
		}
		.js-popup form {
			margin: 0px;
			width: 120px;
		}
		.js-popup-option:hover {
			color: #f2f2f2;
			background-color: #5d5d5d;
		}
		.js-popup--is-active {
			color: #fff;
			background-color: #c53131;
		}
		#lightbox .block-send-to-game-log{
			display:none;
		}
		</style>`))

		$(this).siblings('.sidebar-panel-loading-indicator').remove();
	});

	iframe.attr('src', url);
}
