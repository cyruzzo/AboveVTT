const POLYGON_CLOSE_DISTANCE = 15;
const WALL_UNDO_MAX = 100;
function pushWallUndo(entry) {
	if (!window.wallUndo) window.wallUndo = [];
	window.wallUndo.push(entry);
	if (window.wallUndo.length > WALL_UNDO_MAX) window.wallUndo.shift();
}
const doorColors = {
	0: {
		'open': "rgba(255, 100, 255, 0.5)", // door
		'closed': "rgba(255, 100, 255, 1)"
	},
	1: {
		'open': "rgba(255, 255, 0, 0.5)", // window
		'closed': "rgba(255, 255, 0, 1)"
	},
	2: {
		'open': "rgba(150, 50, 150, 0.5)", // locked door
		'closed': "rgba(150, 50, 150, 1)"
	},
	3: {
		'open': "rgba(150, 150, 0, 0.5)", // locked window
		'closed': "rgba(150, 150, 0, 1)"
	},
	4: {
		'open': "rgba(100, 0, 255, 0.5)", //secret door
		'closed': "rgba(100, 0, 255, 1)"
	},
	5: {
		'open': "rgba(50, 0, 180, 0.5)", // secret locked door
		'closed': "rgba(50, 0, 180, 1)"
	},
	6: {
		'open': "rgba(50, 255, 255, 0.5)", // secret window
		'closed': "rgba(50, 255, 255, 1)"
	},
	7: {
		'open': "rgba(50, 180, 180, 0.5)", // secret locked window
		'closed': "rgba(50, 180, 180, 1)"
	},
	8: {
		'open': "rgba(255, 150, 0, 0.5)", // curtain
		'closed': "rgba(255, 150, 0, 1)"
	},
	9: {
		'open': "rgba(150, 100, 0, 0.5)", // locked curtain
		'closed': "rgba(150, 100, 0, 1)"
	},
	10: {
		'open': "rgba(180, 0, 0, 0.5)", // secret curtain
		'closed': "rgba(180, 0, 0, 1)"
	},
	11: {
		'open': "rgba(100, 25, 0, 0.5)", // secret locked curtain
		'closed': "rgba(100, 25, 0, 1)"
	},
	12: {
		'open': "rgba(25, 25, 180, 0.5)", // portal
		'closed': "rgba(25, 25, 180, 1)"
	},	
	13: {
		'open': "rgba(10, 10, 50, 0.5)", // secret portal
		'closed': "rgba(10, 10, 50, 1)"
	},
};
var doorColorsArray = [];

for(let i in doorColors){
	for(let j in doorColors[i]){
		doorColorsArray.push(doorColors[i][j])
	}
}
function sync_fog(){
	window.MB.sendMessage("custom/myVTT/fogdata",window.REVEALED);
}

function sync_drawings(options = {newDraw: true, wallsChanged: false}){
	const {newDraw, wallsChanged} = {newDraw: true, wallsChanged: false, ...options};
	if(!window.DM && newDraw == true){
		if(window.playerDrawUndo == undefined)
			window.playerDrawUndo = [];
		window.playerDrawUndo.push(window.DRAWINGS[window.DRAWINGS.length-1]);
		if (window.playerDrawUndo.length > WALL_UNDO_MAX) window.playerDrawUndo.shift();
	}
	if(wallsChanged)
		window.DRAWINGS.unshift("wallsChanged");

	window.MB.sendMessage("custom/myVTT/drawdata",window.DRAWINGS);

	if(wallsChanged)
		window.DRAWINGS.shift();
}

async function create_walls_from_mask_file(file, alphaThreshold = 64) {
	const imageUrl = await new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(reader.result);
		reader.onerror = reject;
		reader.readAsDataURL(file);
	});
	const image = await new Promise((resolve, reject) => {
		const source = new Image();
		source.onload = () => resolve(source);
		source.onerror = reject;
		source.src = imageUrl;
	});
	const {sceneWidth, sceneHeight} = getSceneMapSize();
	if (!sceneWidth || !sceneHeight) return;
	const sampleSize = 1;
	const columns = Math.ceil(sceneWidth/sampleSize);
	const rows = Math.ceil(sceneHeight/sampleSize);
	const canvas = new OffscreenCanvas(columns, rows);
	const context = canvas.getContext("2d", {willReadFrequently: true});
	context.drawImage(image, 0, 0, columns, rows);
	const pixels = context.getImageData(0, 0, columns, rows).data;
	const solid = (column, row) => pixels[(row * columns + column) * 4 + 3] >= alphaThreshold;
	const segments = [];
	const segmentCases = {
		1: [['left', 'top']],
		2: [['top', 'right']],
		3: [['left', 'right']],
		4: [['right', 'bottom']],
		5: [['left', 'top'], ['right', 'bottom']],
		6: [['top', 'bottom']],
		7: [['left', 'bottom']],
		8: [['bottom', 'left']],
		9: [['top', 'bottom']],
		10: [['top', 'right'], ['bottom', 'left']],
		11: [['right', 'bottom']],
		12: [['left', 'right']],
		13: [['top', 'right']],
		14: [['left', 'top']]
	};

	for (let row = 0; row < rows - 1; row++) {
		for (let column = 0; column < columns - 1; column++) {
			const mask =
				(solid(column, row) ? 1 : 0) |
				(solid(column + 1, row) ? 2 : 0) |
				(solid(column + 1, row + 1) ? 4 : 0) |
				(solid(column, row + 1) ? 8 : 0);
			const edgePoints = {
				top: [(column + 0.5) * sampleSize, row * sampleSize],
				right: [(column + 1) * sampleSize, (row + 0.5) * sampleSize],
				bottom: [(column + 0.5) * sampleSize, (row + 1) * sampleSize],
				left: [column * sampleSize, (row + 0.5) * sampleSize]
			};

			for (const [start, end] of segmentCases[mask] || []) {
				segments.push([...edgePoints[start], ...edgePoints[end]]);
			}
		}
	}

	const pointKey = point => `${point[0]},${point[1]}`;
	const edges = segments.map(([x1, y1, x2, y2]) => ({
		start: [x1, y1],
		end: [x2, y2],
		used: false
	}));
	const edgesByPoint = new Map();
	for (let edgeIndex = 0; edgeIndex < edges.length; edgeIndex++) {
		for (const point of [edges[edgeIndex].start, edges[edgeIndex].end]) {
			const key = pointKey(point);
			if (!edgesByPoint.has(key)) edgesByPoint.set(key, []);
			edgesByPoint.get(key).push(edgeIndex);
		}
	}
	const contours = [];

	for (const edge of edges) {
		if (edge.used) continue;

		edge.used = true;
		const contour = [edge.start, edge.end];

		while (pointKey(contour[0]) !== pointKey(contour[contour.length - 1])) {
			const lastPoint = contour[contour.length - 1];
			const nextIndex = edgesByPoint.get(pointKey(lastPoint))?.find(index => !edges[index].used);
			if (nextIndex === undefined) break;

			const next = edges[nextIndex];
			next.used = true;
			contour.push(pointKey(next.start) === pointKey(lastPoint) ? next.end : next.start);
		}

		contours.push(contour);
	}

	const pointLineDistance = (point, start, end) => {
		const dx = end[0] - start[0];
		const dy = end[1] - start[1];

		if (!dx && !dy) return Math.hypot(point[0] - start[0], point[1] - start[1]);

		return Math.abs(dy * point[0] - dx * point[1] + end[0] * start[1] - end[1] * start[0]) / Math.hypot(dx, dy);
	};

	const simplifyPath = (points, tolerance) => {
		const keep = new Array(points.length).fill(false);
		keep[0] = true;
		keep[points.length - 1] = true;
		const ranges = [[0, points.length - 1]];

		while (ranges.length) {
			const [start, end] = ranges.pop();
			let distance = 0;
			let index = -1;

			for (let point = start + 1; point < end; point++) {
				const candidateDistance = pointLineDistance(points[point], points[start], points[end]);

				if (candidateDistance > distance) {
					distance = candidateDistance;
					index = point;
				}
			}
			if (distance > tolerance) {
				keep[index] = true;
				ranges.push([start, index], [index, end]);
			}
		}

		return points.filter((point, index) => keep[index]);
	};

	const mergeTolerance = Math.max(2, sampleSize)*4;
	const simplifyForMerge = path => mergeTolerance > 2
		? simplifyPath(simplifyPath(path, 2), mergeTolerance)
		: simplifyPath(path, 2);

	const simplifyCollinearPath = (points, closed) => {
		const simplified = points.slice();
		const distanceTolerance = mergeTolerance;
		const fuzzTolerance = distanceTolerance * 2;
		const shortSegmentLength = mergeTolerance * 3;
		let changed = true;

		while (changed && simplified.length > (closed ? 3 : 2)) {
			changed = false;

			for (let index = closed ? 0 : 1; index < (closed ? simplified.length : simplified.length - 1); index++) {
				const previous = simplified[(index - 1 + simplified.length) % simplified.length];
				const current = simplified[index];
				const next = simplified[(index + 1) % simplified.length];
				const previousDirection = [current[0] - previous[0], current[1] - previous[1]];
				const nextDirection = [next[0] - current[0], next[1] - current[1]];
				const previousLength = Math.hypot(previousDirection[0], previousDirection[1]);
				const nextLength = Math.hypot(nextDirection[0], nextDirection[1]);

				if (!previousLength || !nextLength) {
					simplified.splice(index, 1);
					changed = true;
					break;
				}

				const currentDistance = pointLineDistance(current, previous, next);
				if (currentDistance <= distanceTolerance ||
					(currentDistance <= fuzzTolerance && previousLength <= shortSegmentLength && nextLength <= shortSegmentLength)) {
					simplified.splice(index, 1);
					changed = true;
					break;
				}
			}
		}

		return simplified;
	};
	const straightenPath = (points, closed) => {
		const simplified = points.slice();
		const distanceTolerance = mergeTolerance;
		const minimumRunLength = mergeTolerance * 2;
		let changed = true;

		while (changed && simplified.length > (closed ? 3 : 2)) {
			changed = false;
			const limit = closed ? simplified.length : simplified.length - 1;

			for (let start = 0; start < limit - 2; start++) {
				for (let end = start + 2; end < limit; end++) {
					const runLength = Math.hypot(
						simplified[end][0] - simplified[start][0],
						simplified[end][1] - simplified[start][1]
					);
					if (runLength < minimumRunLength) continue;

					let withinTolerance = true;
					for (let index = start + 1; index < end; index++) {
						if (pointLineDistance(simplified[index], simplified[start], simplified[end]) > distanceTolerance) {
							withinTolerance = false;
							break;
						}
					}
					if (!withinTolerance) continue;

					simplified.splice(start + 1, end - start - 1);
					changed = true;
					break;
				}
				if (changed) break;
			}
		}

		return simplified;
	};

	const simplifiedSegments = [];

	for (const contour of contours) {
		const closed = pointKey(contour[0]) === pointKey(contour[contour.length - 1]);
		const points = closed ? contour.slice(0, -1) : contour;
		if (points.length < 2) continue;

		let simplified;

		if (closed) {
			let farthest = 1;

			for (let point = 2; point < points.length; point++) {
				const distance = Math.hypot(points[point][0] - points[0][0], points[point][1] - points[0][1]);
				const farthestDistance = Math.hypot(points[farthest][0] - points[0][0], points[farthest][1] - points[0][1]);

				if (distance > farthestDistance) farthest = point;
			}

			const firstHalf = simplifyForMerge(points.slice(0, farthest + 1));
			const secondHalf = simplifyForMerge([...points.slice(farthest), points[0]]);
			simplified = firstHalf.concat(secondHalf.slice(1, -1));
			simplified = simplifyCollinearPath(simplified, true);
			simplified = straightenPath(simplified, true);
		}
		else {
			simplified = simplifyForMerge(points);
			simplified = simplifyCollinearPath(simplified, false);
			simplified = straightenPath(simplified, false);
		}

		for (let point = 1; point < simplified.length; point++) {
			simplifiedSegments.push([...simplified[point - 1], ...simplified[point]]);
		}

		if (closed && simplified.length > 2) {
			simplifiedSegments.push([...simplified[simplified.length - 1], ...simplified[0]]);
		}
	}
	const segmentEndpointCounts = new Map();
	for (const [x1, y1, x2, y2] of simplifiedSegments) {
		for (const key of [`${x1},${y1}`, `${x2},${y2}`]) {
			segmentEndpointCounts.set(key, (segmentEndpointCounts.get(key) ?? 0) + 1);
		}
	}
	const minimumIsolatedWallLength = window.CURRENT_SCENE_DATA.hpps ?? 25;
	const wallSegments = simplifiedSegments.filter(([x1, y1, x2, y2]) =>
		Math.hypot(x2 - x1, y2 - y1) >= minimumIsolatedWallLength ||
		segmentEndpointCounts.get(`${x1},${y1}`) > 1 ||
		segmentEndpointCounts.get(`${x2},${y2}`) > 1
	);
	const wallScale = window.CURRENT_SCENE_DATA.conversion ?? 1;
	const walls = wallSegments.map(([x1, y1, x2, y2]) => [
		'line',
		'wall',
		'rgba(0, 255, 0, 1)',
		Math.min(x1, sceneWidth),
		Math.min(y1, sceneHeight),
		Math.min(x2, sceneWidth),
		Math.min(y2, sceneHeight),
		6,
		wallScale,
		0,
		'',
		''
	]);

	window.DRAWINGS.push(...walls);
	pushWallUndo({undo: walls.map(wall => [...wall])});
	redraw_light_walls({wallsChanged: true});
	redraw_light();
	redraw_fog();
	redraw_elev();
	redraw_drawn_light();
	redraw_drawings();
	sync_drawings({wallsChanged: true});
	return walls.length;
}

function create_walls_from_trace(points) {
	const {sceneWidth, sceneHeight} = getSceneMapSize();
	if (!sceneWidth || !sceneHeight || !Array.isArray(points)) return [];

	const sceneScale = window.CURRENT_SCENE_DATA.scale_factor || 1;
	const path = [];
	for (const point of points) {
		const current = [
			Math.max(0, Math.min(point.x, sceneWidth * sceneScale)),
			Math.max(0, Math.min(point.y, sceneHeight * sceneScale))
		];
		const previous = path[path.length - 1];
		if (!previous || Math.hypot(current[0] - previous[0], current[1] - previous[1]) >= 2) {
			path.push(current);
		}
	}
	if (path.length < 2) return [];

	const pointLineDistance = (point, start, end) => {
		const dx = end[0] - start[0];
		const dy = end[1] - start[1];
		if (!dx && !dy) return Math.hypot(point[0] - start[0], point[1] - start[1]);
		return Math.abs(dy * point[0] - dx * point[1] + end[0] * start[1] - end[1] * start[0]) / Math.hypot(dx, dy);
	};
	const tolerance = Math.max(2, Math.min(8, (window.CURRENT_SCENE_DATA.hpps ?? 25) / 8));
	const keep = new Array(path.length).fill(false);
	keep[0] = true;
	keep[path.length - 1] = true;
	const ranges = [[0, path.length - 1]];

	while (ranges.length) {
		const [start, end] = ranges.pop();
		let farthestDistance = tolerance;
		let farthestIndex = -1;
		for (let index = start + 1; index < end; index++) {
			const distance = pointLineDistance(path[index], path[start], path[end]);
			if (distance > farthestDistance) {
				farthestDistance = distance;
				farthestIndex = index;
			}
		}
		if (farthestIndex !== -1) {
			keep[farthestIndex] = true;
			ranges.push([start, farthestIndex], [farthestIndex, end]);
		}
	}

	const simplified = path.filter((point, index) => keep[index]);
	const walls = [];
	const wallScale = window.CURRENT_SCENE_DATA.scale_factor * window.CURRENT_SCENE_DATA.conversion;
	for (let index = 1; index < simplified.length; index++) {
		const [x1, y1] = simplified[index - 1];
		const [x2, y2] = simplified[index];
		if (Math.hypot(x2 - x1, y2 - y1) < 2) continue;
		walls.push([
			'line',
			'wall',
			window.DRAWCOLOR,
			x1,
			y1,
			x2,
			y2,
			window.LINEWIDTH,
			wallScale,
			window.DRAWLOCATION,
			window.wallBottom,
			window.wallTop
		]);
	}
	return walls;
}



function roundRect(ctx, x, y, width, height, radius, fill, stroke) {

	if (typeof stroke == "undefined" ) {
	  stroke = true;
	}
	if (typeof radius === "undefined") {
	  radius = 5;
	}
	ctx.beginPath();
	ctx.moveTo(x + radius, y);
	ctx.lineTo(x + width - radius, y);
	ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
	ctx.lineTo(x + width, y + height - radius);
	ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
	ctx.lineTo(x + radius, y + height);
	ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
	ctx.lineTo(x, y + radius);
	ctx.quadraticCurveTo(x, y, x + radius, y);
	ctx.closePath();
	if (stroke) {
	  ctx.stroke();
	}
	if (fill) {
	  ctx.fill();
	}
}
/**
* @returns {{sceneHeight: number, sceneWidth: number}}
*/
function getSceneMapSize() {
	if(window.CURRENT_SCENE_DATA?.width === undefined)
		return {sceneWidth: 0, sceneHeight: 0}
	return {sceneWidth: window.CURRENT_SCENE_DATA.width, sceneHeight: window.CURRENT_SCENE_DATA.height }
}
/**
 * Class to manage measure waypoints
 */
class WaypointManagerClass {

	constructor(){
		this.canvas=undefined;
		this.ctx=undefined;
		this.numWaypoints = 0;
		
		/**
		* @type {{startX: number, startY: number, endX: number, endY: number, distance: number}[]}
		*/
		this.coords = [];
		this.currentWaypointIndex = 0;
		this.mouseDownCoords = { mousex: undefined, mousey: undefined };
		this.timeout = undefined;
		/**
		* @type {number | undefined}
		*/
		this.fadeoutAnimationId = undefined;
		this.drawStyle = {
			lineWidth: Math.max(25 * Math.max((1 - window.ZOOM), 0), 5),
			color: window.color ? window.color : "#f2f2f2",
			outlineColor: "black",
			textColor: "black",
			backgroundColor: "rgba(255, 255, 255, 0.7)"
		}
		this.playerId = window.PLAYER_ID;
		this.throttleDrawQueued = false;
		this.pendingDrawArgs = null;
		this.pendingDrawFrame = null;
		this.throttleDraw = throttle((callback) => {
			if(this.throttleDrawQueued == true)
				return;
			this.throttleDrawQueued = true
			requestAnimationFrame(()=>{
				try{
					callback();
					this.throttleDrawQueued = false;
				}catch{
					this.throttleDrawQueued = false;
				}

			})
		}, 1000/60);
	}

	resetDefaultDrawStyle(){
		this.drawStyle = {
			lineWidth: Math.max(25 * Math.max((1 - window.ZOOM), 0), 5),
			color: window.color ? window.color : "#f2f2f2",
			outlineColor: "black",
			textColor: "black",
			backgroundColor: "rgba(255, 255, 255, 0.7)"
		}
	}

	// Set canvas and further set context

	setCanvas(canvas) {

		this.canvas = canvas;
		this.ctx = canvas.getContext("2d");
	}

	// Are we in the middle of measuring?
	isMeasuring() {

		return this.numWaypoints != 0;
	}

	// Store a waypoint in the array
	storeWaypoint(index, startX, startY, endX, endY) {

		// Check if we have this waypoint in our array, if not then increment how many waypoints we have
		if (typeof this.coords[index] === 'undefined') {
			this.numWaypoints++;
		}

		// If this is the first segment we store the values as passed in
		if (this.numWaypoints == 1) {
			this.coords[index] = { startX: startX, startY: startY, endX: endX, endY: endY, distance: 0 };
		}
		else {
			// If this is NOT the first, then we stitch the segments together by setting the start of this one to the end of the previous one
			this.coords[index] = { startX: this.coords[index - 1].endX, startY: this.coords[index - 1].endY, endX: endX, endY: endY, distance: 0 };
		}
	}

	/**
	* Draw a nice circle
	* @param x {number}
	* @param y {number}
	* @returns {string} <circle> tag
	*/
	makeBobble(x, y) {
		/*
		this.ctx.beginPath();
		this.ctx.arc(x, y, radius, 0, 2 * Math.PI, false);
		this.ctx.lineWidth = radius
		this.ctx.strokeStyle = this.drawStyle.outlineColor
		this.ctx.stroke();
		this.ctx.fillStyle =  this.drawStyle.color
		this.ctx.fill();
		*/
	    return `<circle cx='${x}' cy='${y}' fill='${this.drawStyle.color}' stroke='${this.drawStyle.outlineColor}' />`;
	}

	// Increment the current index into the array of waypoints, and draw a small indicator
	checkNewWaypoint(mousex, mousey) {
		this.currentWaypointIndex++;
	}

	// Track mouse moving
	registerMouseMove(mousex, mousey) {

		this.mouseDownCoords.mousex = mousex;
		this.mouseDownCoords.mousey = mousey;
	}

	// On mouse up, clear out the waypoints
	clearWaypoints(cancelFadeout=true) {
		this.numWaypoints = 0;
		this.coords = [];
		this.currentWaypointIndex = 0;
		this.mouseDownCoords = { mousex: undefined, mousey: undefined };
		if(cancelFadeout)
			this.cancelFadeout();
	}

	// Helper function to convert mouse coordinates to 'snap' or 'centre of current grid cell' coordinates
	getSnapPointCoords(x, y) {
		if (!$('#ruler_menu').hasClass('button-enabled')) {
			// only snap if the ruler tool is selected.
			// The select tool manages the snapping based on ctrl key, scene settings, etc. so let it do it's thing
			return { x: x, y: y };
		}

		x -= window.CURRENT_SCENE_DATA.offsetx;
		y -= window.CURRENT_SCENE_DATA.offsety;

		let gridSize = window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor;
		let currGridX = Math.floor(x / gridSize);
		let currGridY = Math.floor(y / gridSize);
		let snapPointXStart = (currGridX * gridSize) + (gridSize/2);
		let snapPointYStart = (currGridY * gridSize);

		// Add in scene offset
		snapPointXStart += window.window.CURRENT_SCENE_DATA.offsetx/window.CURRENT_SCENE_DATA.scale_factor;
		snapPointYStart += window.window.CURRENT_SCENE_DATA.offsety/window.CURRENT_SCENE_DATA.scale_factor;

		return { x: snapPointXStart, y: snapPointYStart }
	}

	/**
	* Find ruler container for this player or create it
	* @param playerId {string | boolean}
	*/
	getOrCreateDrawingContainer(playerId) {
		playerId = `${playerId}`;
		const rulerContainerId = `ruler-container-${playerId.replace(' ','')}`;

		let rulerContainer = document.getElementById(rulerContainerId)
		if (!rulerContainer) {
			const rulerContainerDiv = document.createElement("div");
			rulerContainerDiv.id = rulerContainerId;
			document.getElementById("VTT").append(rulerContainerDiv);

			// re-query to get created element
			rulerContainer = document.getElementById(rulerContainerId);
		}
		return rulerContainer;
	}

	/**
	* Empties ruler container for this player
	* @param playerId
	*/
	clearWaypointDrawings(playerId) {
		let rulerContainer = this.getOrCreateDrawingContainer(playerId)
		if (!rulerContainer) {
			// it's empty then
			return;
		}

		rulerContainer.innerHTML = "";
		if (window.PEER_TOKEN_DRAGGING != undefined && window.PEER_TOKEN_DRAGGING[playerId]) {
	        const html = window.PEER_TOKEN_DRAGGING[playerId];
	        delete window.PEER_TOKEN_DRAGGING[playerId];
	        $(html).remove();
      	}
	}



	/**
	* Draw the waypoints, note that we sum up the cumulative distance
	* @param labelX {number | undefined} if provided, move last text of last waypoint there
	* @param labelY {number | undefined} if provided, move last text of last waypoint there
	* @param alpha {number | undefined} set alpha of drawings to this, 1 if unset
	* @param playerId {string | false | undefined} `window.PLAYER_ID` if unset
	*/
	draw(labelX = undefined, labelY = undefined, alpha = 1, playerId=window.PLAYER_ID) {
		this.pendingDrawArgs = { labelX, labelY, alpha, playerId };
		if (this.pendingDrawFrame !== null) {
			return;
		}

		this.pendingDrawFrame = requestAnimationFrame(() => {
			const args = this.pendingDrawArgs;
			this.pendingDrawArgs = null;
			this.pendingDrawFrame = null;
			if (!args) {
				return;
			}

			const sceneMapSize = getSceneMapSize();
			let cumulativeDistance = 0;
			this.numberOfDiagonals = 0;
			let elementsToDraw = "";
			const [sceneWidth, sceneHeight] = [sceneMapSize.sceneWidth, sceneMapSize.sceneHeight];
			const bobbles = $(`<svg viewbox='0 0 ${sceneWidth} ${sceneHeight}' width='${sceneWidth}' height='${sceneHeight}' class='ruler-svg-bobbles' style='top:0px; left:0px;'></svg>`);
			const lines = $(`<svg viewbox='0 0 ${sceneWidth} ${sceneHeight}' width='${sceneWidth}' height='${sceneHeight}' class='ruler-svg-line' style='top:0px; left:0px;'></svg>`);

			for (let i = 0; i < this.coords.length; i++) {
				if (i < this.coords.length - 1) {
					elementsToDraw += this.makeWaypointSegment(this.coords[i], cumulativeDistance, undefined, undefined, sceneMapSize, bobbles, lines);
				} else {
					elementsToDraw += this.makeWaypointSegment(this.coords[i], cumulativeDistance, args.labelX, args.labelY, sceneMapSize, bobbles, lines);
				}

				cumulativeDistance += this.coords[i].distance
			}
			elementsToDraw = `${lines[0].outerHTML}${elementsToDraw}${bobbles[0].outerHTML}`

			const rulerContainer = this.getOrCreateDrawingContainer(args.playerId);
			const self = this;
			this.throttleDraw(function(){
				if(args.alpha > 0){
					rulerContainer.style.setProperty("--svg-text-alpha", args.alpha.toString());
					rulerContainer.innerHTML = elementsToDraw;	
				}
				else{
					self.clearWaypointDrawings(args.playerId);
				}
			})
		});
	}

	/**
	* Make a waypoint segment SVGs with all the lines and labels etc.
	* @param coord {{startX: number, startY: number, endX: number, endY: number, distance: number}}
	* @param cumulativeDistance {number}
	* @param labelX {number}
	* @param labelY {number}
	* @param sceneMapSize {{sceneHeight: number, sceneWidth: number}}
	* @returns {string} SVG elements for waypoint line and label
	*/
	makeWaypointSegment(coord, cumulativeDistance, labelX, labelY, sceneMapSize, bobbles, lines) {
		// Snap to centre of current grid square
		let gridSize =  window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor;
		let snapPointXStart = coord.startX;
		let snapPointYStart = coord.startY;
	

		let snapPointXEnd = coord.endX;
		let snapPointYEnd = coord.endY;
		let unitSymbol;
		// Pull the scene data for units, unless it doesn't exist (i.e. older maps)
		if (typeof window.CURRENT_SCENE_DATA.upsq !== "undefined")
			unitSymbol = window.CURRENT_SCENE_DATA.upsq;
		else
			unitSymbol = 'ft'

		// Calculate the distance and set into the waypoint object
		const xAdjustment = window.CURRENT_SCENE_DATA.scaleAdjustment?.x != undefined ? window.CURRENT_SCENE_DATA.scaleAdjustment.x : 1;
		const yAdjustment = window.CURRENT_SCENE_DATA.scaleAdjustment?.y != undefined ? window.CURRENT_SCENE_DATA.scaleAdjustment.y : 1;
		const xLength = Math.abs(snapPointXStart - snapPointXEnd)/xAdjustment;
		const yLength = Math.abs(snapPointYStart - snapPointYEnd)/yAdjustment;
		let distance = Math.max(xLength, yLength);
		const rulerType = $('#ruler_menu .button-enabled').attr('data-type');
		if(window.CURRENT_SCENE_DATA.gridType != undefined){
			if((xLength > yLength && window.CURRENT_SCENE_DATA.gridType != 1 && rulerType != 'euclidean') || (window.CURRENT_SCENE_DATA.gridType == 2 && rulerType == 'euclidean')){
				gridSize = grid_size(true, false)[0];
			} else if((xLength < yLength && window.CURRENT_SCENE_DATA.gridType != 1 && rulerType != 'euclidean' )|| (window.CURRENT_SCENE_DATA.gridType == 3 && rulerType == 'euclidean')){
				gridSize = grid_size(true, false)[1];
			}
		}
		
		

		const eucDistance = Math.sqrt(xLength*xLength+yLength*yLength)/gridSize * window.CURRENT_SCENE_DATA.fpsq;
		distance = Math.round(distance / gridSize);

		let addedDistance = 0;
		
		if(rulerType == "fiveten" ){		
        	const dx = Math.round(xLength / gridSize);
       		const dy = Math.round(yLength / gridSize);
       		//The below keeps the even/odd count for number of diagonals based on last waypoint position and sets addedDistance to the number of extra squares depending on the starting pattern.
       		//If the last waypoint ended on even it follows the 1,2,1 squares pattern. If the last waypoint ended on odd it follows the 2,1,2 squares pattern for the next diagonal segments.

			this.numberOfDiagonals = this.numberOfDiagonals%2 == 0 ? Math.min(dx, dy) : Math.min(dx, dy)+1;
			addedDistance = Math.floor(this.numberOfDiagonals/2);
		}

		distance = (rulerType == 'euclidean') ? eucDistance : (distance+addedDistance) * window.CURRENT_SCENE_DATA.fpsq;
		
		coord.distance = distance;

		let textX = 0;
		let textY = 0;
		let margin = 2;

		// Setup text metrics
		let fontSize = Math.max(75 * Math.max((1 - window.ZOOM), 0)/window.CURRENT_SCENE_DATA.scale_factor, 26)
		const totalDistance = Number.isInteger(distance + cumulativeDistance)
			? (distance + cumulativeDistance)
			: (distance + cumulativeDistance).toFixed(1)
		let text = `${totalDistance}${unitSymbol}`
		let textMetrics = this.ctx.measureText(text);

		let textRect = { width: 0 }

		if (labelX !== undefined && labelY !== undefined) {
			textRect.width = textMetrics.width + (margin * 3);

			textX = (labelX);
			textY = (labelY);
		} else {	
			textRect.width = textMetrics.width + (margin * 3);

			textX = snapPointXEnd;
			textY = snapPointYEnd;
		}


		const rulerLineSVG = `
			<line x1='${snapPointXStart}' y1='${snapPointYStart}' x2='${snapPointXEnd}' y2='${snapPointYEnd}' stroke="${this.drawStyle.outlineColor}"></line>
			<line x1='${snapPointXStart}' y1='${snapPointYStart}' x2='${snapPointXEnd}' y2='${snapPointYEnd}' stroke="${this.drawStyle.color}"></line>
		`;
		lines.append(rulerLineSVG);

		
		if(bobbles.children().length == 0){
			const startBobble = this.makeBobble(snapPointXStart, snapPointYStart);
			const endBobble = this.makeBobble(snapPointXEnd, snapPointYEnd)
			bobbles.append(startBobble, endBobble);
		}
		else{
			const endBobble = this.makeBobble(snapPointXEnd, snapPointYEnd)
			bobbles.append(endBobble);
		}

		const textSVG = `
			<svg class='ruler-svg-text' style='top:${textY*window.CURRENT_SCENE_DATA.scale_factor}px; left:${textX*window.CURRENT_SCENE_DATA.scale_factor}px; width:${textRect.width}px;'>
				<text x="1" y="11">
					${text}
				</text>
			</svg>
		`;
	
		return `${textSVG}`;
	}

	/**
	 * redraws the waypoints using various levels of opacity until completely clear
	 * then removes all waypoints and resets canvas opacity
	 */
	fadeoutMeasuring(playerID){
		let alpha = 1.0
		const self = this

		// only ever allow a single fadeout to occur
		if (self.fadeoutAnimationId) {
			self.cancelFadeout(true);
		}

		let prevFrameTime= undefined;
		let deltaTime = 0;
		/**
		* This is a function expression to make sure `this` is available.
		* @type {FrameRequestCallback}
		*/
		const fadeout = (time) =>{
			if (prevFrameTime === undefined) {
				deltaTime = 0;
			} else {
				deltaTime = time - prevFrameTime;
			}
			prevFrameTime = time;


			this.throttleDraw(function(){
				self.draw(undefined, undefined, alpha, playerID)
				if (window.PEER_TOKEN_DRAGGING != undefined && window.PEER_TOKEN_DRAGGING[self.playerId]) {
			        const html = window.PEER_TOKEN_DRAGGING[self.playerId];
			        $(html).css('opacity', 0.5 * alpha);
		      	}
			})
			
			alpha = alpha - (0.08 * deltaTime / 100); // 0.08 per 100 ms
			if (alpha <= 0.0 || this.fadeoutAnimationId == undefined) {
				self.clearWaypoints();
				self.throttleDraw(function(){
					self.clearWaypointDrawings(self.playerId)
				})
				return;
			}

			self.fadeoutAnimationId = requestAnimationFrame(fadeout)
		};
		
		self.fadeoutAnimationId = requestAnimationFrame(fadeout);
	}

	/**
	 *
	 */
	cancelFadeout(dontClearCanvas=false){
		cancelAnimationFrame(this.fadeoutAnimationId);
		this.fadeoutAnimationId = undefined	
		const self = this
		if(!dontClearCanvas){
			self.throttleDraw(function(){
				self.clearWaypointDrawings(self.playerId)
			})
		}

	}
};


function is_token_under_fog(tokenid, fogContext=undefined){
	if((window.DM && !window.SelectedTokenVision) || window.TOKEN_OBJECTS[tokenid].options.revealInFog)
		return false;
	if(fogContext == undefined){
		fogContext = $('#fog_overlay')[0].getContext('2d');
	}
	let left = (parseInt(window.TOKEN_OBJECTS[tokenid].options.left) + (window.TOKEN_OBJECTS[tokenid].options.size / 2)) / window.CURRENT_SCENE_DATA.scale_factor;
	let top = (parseInt(window.TOKEN_OBJECTS[tokenid].options.top) + (window.TOKEN_OBJECTS[tokenid].options.size / 2)) / window.CURRENT_SCENE_DATA.scale_factor;
	let pixeldata = fogContext.getImageData(left, top, 1, 1).data;

	if (pixeldata[3] >= 100)
		return true;
	else
		return false;
}

function in_fog_or_dark_image_data(tokenid, imageData, fogImageData) {
	const token = window.TOKEN_OBJECTS[tokenid];
	const sceneScale = window.CURRENT_SCENE_DATA.scale_factor;
	if (token.options.tokenStyleSelect === 'roof') {
		if (!fogImageData) return true;
		const points = roof_area_points(token).map(point => ({x: point.x / sceneScale, y: point.y / sceneScale}));
		for (let i = 0; i < points.length; i++) {
			const a = points[i], b = points[(i + 1) % points.length];
			const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))));
			for (let step = 0; step <= steps; step++) {
				const x = Math.round(a.x + (b.x - a.x) * step / steps);
				const y = Math.round(a.y + (b.y - a.y) * step / steps);
				if (x < 0 || x >= fogImageData.width || y < 0 || y >= fogImageData.height) continue;
				const index = (x + y * fogImageData.width) * 4;
				if (fogImageData.data[index + 3] < 100) return false;
			}
		}
		return true;
	}
	if (imageData == undefined) {
		return false;
	}
	const centerX = Math.round((parseFloat(token.options.left) + token.sizeWidth() / 2) / sceneScale);
	const centerY = Math.round((parseFloat(token.options.top) + token.sizeHeight() / 2) / sceneScale);
	if (centerX >= 0 && centerX < imageData.width && centerY >= 0 && centerY < imageData.height) {
		const pixel = getPixelFromImageData(imageData, centerX, centerY);
		if (pixel[0] > 4 || pixel[1] > 4 || pixel[2] > 4) return false;
	}
	return true;
}

function is_token_in_raycasting_context(tokenid, rayContext=undefined){
	if(rayContext == undefined){
		rayContext = $("#raycastingCanvas")[0].getContext('2d');
	}
	const centerX = (window.TOKEN_OBJECTS[tokenid].options.left.replace('px', '') / window.CURRENT_SCENE_DATA.scale_factor) + (window.TOKEN_OBJECTS[tokenid].sizeWidth() / 2 / window.CURRENT_SCENE_DATA.scale_factor)
	const centerY = (window.TOKEN_OBJECTS[tokenid].options.top.replace('px', '') / window.CURRENT_SCENE_DATA.scale_factor) + (window.TOKEN_OBJECTS[tokenid].sizeHeight() / 2 / window.CURRENT_SCENE_DATA.scale_factor)
	let pixeldata = rayContext.getImageData(centerX, centerY, 1, 1).data;
	
	for(let i=0; i<pixeldata.length; i+=4){
		if(pixeldata[i]>4 || pixeldata[i+1]>4 || pixeldata[i+2]>4){
			return true;
		}
	}
				
	return  false;
}

function is_token_in_aoe_context(tokenid, aoeContext=undefined){
	if(aoeContext == undefined)
		return;
	
	let gridSquares = window.TOKEN_OBJECTS[tokenid].options.gridSquares;

	if(gridSquares != undefined){
		gridSquares = Math.max(Math.round(gridSquares), 1);
		let centerSquareLeft = (parseInt(window.TOKEN_OBJECTS[tokenid].options.left)/ window.CURRENT_SCENE_DATA.scale_factor) + window.CURRENT_SCENE_DATA.hpps/2/window.CURRENT_SCENE_DATA.scale_factor;
		let centerSquareTop = (parseInt(window.TOKEN_OBJECTS[tokenid].options.top)/ window.CURRENT_SCENE_DATA.scale_factor) + window.CURRENT_SCENE_DATA.vpps/2/window.CURRENT_SCENE_DATA.scale_factor;
		let pixeldata = aoeContext.getImageData(centerSquareLeft - 2, centerSquareTop -2, 4, 4).data;

		for(let x = 0; x<=gridSquares-1; x++){
			let left = centerSquareLeft + (window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor)*x;
			for(let y = 0; y<=gridSquares-1; y++){
				let top = centerSquareTop + (window.CURRENT_SCENE_DATA.vpps/window.CURRENT_SCENE_DATA.scale_factor)*y;
				let pixeldata = aoeContext.getImageData(left-2, top-2, 4, 4).data;
				for(let i=0; i<pixeldata.length; i+=4){
					if(pixeldata[i]>100 || pixeldata[i+1]>100 || pixeldata[i+2]>100){
						return true;
					}
				}
			}	
		}
	}			
	return  false;
}
function is_token_under_light_aura(tokenid, lightContext=undefined){
	if(lightContext == undefined){
		lightContext = window.lightInLos.getContext('2d');
	}

	let pixeldata = lightContext.getImageData(parseInt(window.TOKEN_OBJECTS[tokenid].options.left)/ window.CURRENT_SCENE_DATA.scale_factor, parseInt(window.TOKEN_OBJECTS[tokenid].options.top)/ window.CURRENT_SCENE_DATA.scale_factor,  window.TOKEN_OBJECTS[tokenid].sizeWidth()/window.CURRENT_SCENE_DATA.scale_factor, window.TOKEN_OBJECTS[tokenid].sizeHeight()/window.CURRENT_SCENE_DATA.scale_factor).data;
	
	for(let i=0; i<pixeldata.length; i+=4){
		if(pixeldata[i]>4 || pixeldata[i+1]>4 || pixeldata[i+2]>4){
			return true;
		}
	}
				
	return  false;
}

function is_token_under_truesight_aura(tokenid, imageData){
	if (imageData == undefined)
		return
	let x = parseInt(window.TOKEN_OBJECTS[tokenid].options.left) / window.CURRENT_SCENE_DATA.scale_factor;
	const top = parseInt(window.TOKEN_OBJECTS[tokenid].options.top) / window.CURRENT_SCENE_DATA.scale_factor;
	const right = x + (parseInt((window.TOKEN_OBJECTS[tokenid].sizeWidth()) / window.CURRENT_SCENE_DATA.scale_factor));
	const bottom = top + (parseInt((window.TOKEN_OBJECTS[tokenid].sizeHeight()) / window.CURRENT_SCENE_DATA.scale_factor));
	for (; x < right; x++) {
		for (let y = top; y < bottom; y++) {
			const pixeldata = getPixelFromImageData(imageData, x, y)
			if (pixeldata[0] > 4 || pixeldata[1] > 4 || pixeldata[2] > 4)
				return true;
		}
	}
	return false;				

}


function is_door_in_visible_light(door, imageData){

	if (imageData == undefined) {
		return false;
	}
	const centerX = parseInt($(door).css('--mid-x')) / window.CURRENT_SCENE_DATA.scale_factor;
	const centerY = parseInt($(door).css('--mid-y')) / window.CURRENT_SCENE_DATA.scale_factor;
	let pixeldata;

	for(let x=centerX-3; x<=centerX+3; x++){
		for(let y=centerY-3; y<=centerY+3; y++){
			pixeldata = getPixelFromImageData(imageData, x, y);
			if(pixeldata[0]>=5 || pixeldata[1]>=5 || pixeldata[2]>=5)
				return true;
		}
	}

	return false;
}



function check_single_token_visibility(id){

	if (window.DM || $("#fog_overlay").is(":hidden") || window.TOKEN_OBJECTS[id].options.combatGroupToken || window.offScreenCombineContext == undefined)
		return;	
	
	let auraSelectorId = id.replaceAll("/", "").replaceAll('.', '');
	let auraSelector = ".aura-element[id='aura_" + auraSelectorId + "']";
	let selector = "div.token[data-id='" + id + "']";
	let playerTokenId = $(`.token[data-id*='${window.PLAYER_ID}']`).attr("data-id");

	let playerTokenHasVision;

	const fogCanvas = document.getElementById('fog_overlay');
	const lightCanvas = window.lightInLos;



	const tokenObjectValues = Object.values(window.TOKEN_OBJECTS);
	const aPlayerToken = tokenObjectValues.some(d => d.options.id.startsWith('/profile'));
	const playerTokenWithVisionEnabled = aPlayerToken == true && (window.TOKEN_OBJECTS[playerTokenId]?.options?.auraislight === true || (playerTokenId === undefined && tokenObjectValues.some(d => d.options.id.startsWith('/profile') && d.options.auraislight == true)));
	const sharedVisionToken = tokenObjectValues.some(d => d.options.share_vision !== undefined && (d.options.share_vision === true || d.options.share_vision == window.myUser || (d.options.share_vision != false && is_spectator_page())) && d.options.auraislight == true);

	if ((((playerTokenId === undefined && playerTokenWithVisionEnabled) || sharedVisionToken) && (window.walls?.length > 4 || window.CURRENT_SCENE_DATA.darkness_filter > 0)) || (playerTokenId !== undefined && window.TOKEN_OBJECTS[playerTokenId].options.auraislight === true))
		playerTokenHasVision = true
	else
		playerTokenHasVision = false;



	const offScreenCanvas = window.offScreenCombine;
	const offScreenCtx = window.offScreenCombineContext;
	offScreenCtx.globalCompositeOperation = 'source-over';
	if ((window.DM || playerTokenHasVision) && window.CURRENT_SCENE_DATA.disableSceneVision != 1) {
		offScreenCtx.clearRect(0, 0, offScreenCanvas.width, offScreenCanvas.height);
		if(lightCanvas)
			offScreenCtx.drawImage(lightCanvas, 0, 0);
	} else if (aPlayerToken == true || window.CURRENT_SCENE_DATA.disableSceneVision == 1) {
		offScreenCtx.fillStyle = 'rgba(255, 255, 255, 1)';
		offScreenCtx.fillRect(0, 0, offScreenCanvas.width, offScreenCanvas.height)
	}

	offScreenCtx.globalCompositeOperation = 'destination-out';
	offScreenCtx.drawImage(fogCanvas, 0, 0);
	
	const offscreenImageData = offScreenCtx.getImageData(0, 0, offScreenCanvas.width, offScreenCanvas.height);
	const fogImageData = window.TOKEN_OBJECTS[id].options.tokenStyleSelect === 'roof'
		? fogCanvas.getContext('2d').getImageData(0, 0, fogCanvas.width, fogCanvas.height) : undefined;

	const isSelected = window.CURRENTLY_SELECTED_TOKENS.includes(id);

	const sharedVision = (playerTokenId == id || window.TOKEN_OBJECTS[id].options.share_vision == true || window.TOKEN_OBJECTS[id].options.share_vision == window.myUser || (window.TOKEN_OBJECTS[id].options.share_vision && is_spectator_page()));

	const hideThisTokenInFogOrDarkness = window.TOKEN_OBJECTS[id].options.tokenStyleSelect === 'roof' || window.TOKEN_OBJECTS[id].options.revealInFog !== true; //we want to hide this token in fog or darkness
	
	const inVisibleLight = (window.TOKEN_OBJECTS[id].options.tokenStyleSelect !== 'roof' && sharedVision && (!window.SelectedTokenVision || window.CURRENTLY_SELECTED_TOKENS.length == 0 || isSelected)) || in_fog_or_dark_image_data(id, offscreenImageData, fogImageData) === false; // this token is not in fog or darkness and not the players token
	const dmSelected = window.DM === true && isSelected;

	const showThisPlayerToken = window.TOKEN_OBJECTS[id].options.itemType === 'pc' && window.DM !== true && playerTokenId === undefined //show this token when logged in as a player without your own token

	const hideInvisible = dmSelected !== true && window.TOKEN_OBJECTS[id].options.conditions.some(d => d.name == 'Invisible') && !sharedVision

	
	let inTruesight = false;
	if(window.TOKEN_OBJECTS[id].options.hidden !== true && window.TOKEN_OBJECTS[id].conditions.includes('Invisible') && $(`.aura-element-container-clip.truesight`).length>0 ){
		const truesightContext = window.truesightCanvas.getContext('2d');
		const truesightData = truesightContext.getImageData(0, 0, window.truesightCanvas.width, window.truesightCanvas.height);
		inTruesight = is_token_under_truesight_aura(id, truesightData);
	}
	if (showThisPlayerToken !== true && (hideThisTokenInFogOrDarkness === true && inVisibleLight !== true || (window.TOKEN_OBJECTS[id].options.hidden === true && inTruesight !== true) || (hideInvisible === true && inTruesight !== true))) {
		$(selector + "," + auraSelector).toggleClass('notVisible', true);
	}
	else if (window.TOKEN_OBJECTS[id].options.hidden !== true || inTruesight === true) {
		$(selector).css('opacity', 1);
		$(selector).toggleClass('notVisible', false);
		if(window.TOKEN_OBJECTS[id].options.hideaura !== true && id !== playerTokenId)
			$(auraSelector).toggleClass('notVisible', false);
	}
}


// if it was not executed in the last 1 second, execute it immediately and asynchronously
// if it's already scheduled to be executed, return
// otherwise, schedule it to execute in 1 second
async function check_token_visibility(){
	if(window.DM)
		return;
	else if(window.NEXT_CHECK_TOKEN_VISIBILITY  && (window.NEXT_CHECK_TOKEN_VISIBILITY - Date.now() > 0)){
		return;
	}
	else if(!window.NEXT_CHECK_TOKEN_VISIBILITY  || (window.NEXT_CHECK_TOKEN_VISIBILITY - Date.now() < -1000)){
		window.NEXT_CHECK_TOKEN_VISIBILITY = Date.now();
		await do_check_token_visibility();
		return;
	}
	else {
		window.NEXT_CHECK_TOKEN_VISIBILITY = Date.now() + 1000;
		setTimeout(async () => do_check_token_visibility(), 1000);
		return;
	}
}
function getPixelFromImageData(imageData, x, y){
	const index = (Math.round(x) + Math.round(y) * imageData.width) * 4;
	return [
		imageData.data[index + 0],
		imageData.data[index + 1],
		imageData.data[index + 2],
		imageData.data[index + 3],
	]

}
// Areas follow the roof's position, image scale, size, and rotation.
function roof_area_points(token) {
	const options = token.options;
	const width = token.sizeWidth();
	const height = token.sizeHeight();
	const cx = parseFloat(options.left) + width / 2;
	const cy = parseFloat(options.top) + height / 2;
	const area = options.roofPoly;
	const imageScale = options.imageSize ?? 1;
	if(area?.relativePoints?.length >= 3){
		const sizeScale = area.origSize ? options.size / area.origSize : 1;
		const scale = imageScale / (area.origImageSize || 1);
		const rotation = ((options.rotation ?? 0) - (area.origRot ?? 0)) * Math.PI / 180;
		return area.relativePoints.map(point => rotatePoint(
			cx + (point.x * sizeScale - width / 2) * scale,
			cy + (point.y * sizeScale - height / 2) * scale, cx, cy, rotation));
	}
	const halfWidth = width * imageScale / 2, halfHeight = height * imageScale / 2;
	const rotation = (options.rotation ?? 0) * Math.PI / 180;
	return [
		{x: cx - halfWidth, y: cy - halfHeight},
		{x: cx + halfWidth, y: cy - halfHeight},
		{x: cx + halfWidth, y: cy + halfHeight},
		{x: cx - halfWidth, y: cy + halfHeight}
	].map(point => rotatePoint(point.x, point.y, cx, cy, rotation));
}

function do_check_token_visibility() {
	noisy_log("do_check_token_visibility");
	if(window.LOADING)
		return;

	const tokens = Object.values(window.TOKEN_OBJECTS);
	const playerTokenId = document.querySelector(`.token[data-id*='${window.PLAYER_ID}']`)?.getAttribute('data-id');
	const visionTokens = tokens.filter(token => {
		const options = token.options;
		if(!options.auraislight || options.tokenStyleSelect === 'roof' || options.type != undefined || options.combatGroupToken) return false;
		if(window.SelectedTokenVision && window.CURRENTLY_SELECTED_TOKENS.length > 0) {
			if(!window.CURRENTLY_SELECTED_TOKENS.includes(options.id)) return false;
		}
		return window.DM || options.id === playerTokenId || options.share_vision === true ||
			options.share_vision === window.myUser || (options.share_vision && is_spectator_page()) ||
			(playerTokenId === undefined && options.itemType === 'pc');
	});
	for(const token of tokens){
		if (token.options.tokenStyleSelect !== 'roof') {
			const elements = window.ON_SCREEN_TOKENS?.[token.options.id];
			elements?.onScreenToken?.toggleClass('roof-hidden', false);
			elements?.onScreenAura?.toggleClass('roof-hidden', false);
			elements?.onScreenDarknessToken?.toggleClass('roof-hidden', false);
			continue;
		}
		const points = roof_area_points(token);
		const hidden = visionTokens.some(visionToken => {
			const x = parseFloat(visionToken.options.left) + visionToken.sizeWidth() / 2;
			const y = parseFloat(visionToken.options.top) + visionToken.sizeHeight() / 2;
			let inside = false;
			for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
				const a = points[j], b = points[i];
				const cross = (x - a.x) * (b.y - a.y) - (y - a.y) * (b.x - a.x);
				if (Math.abs(cross) < 0.000001 && x >= Math.min(a.x, b.x) && x <= Math.max(a.x, b.x) && y >= Math.min(a.y, b.y) && y <= Math.max(a.y, b.y)) return true;
				if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) inside = !inside;
			}
			return inside;
		});
		const elements = window.ON_SCREEN_TOKENS?.[token.options.id];
		elements?.onScreenToken?.toggleClass('roof-hidden', hidden);
		elements?.onScreenAura?.toggleClass('roof-hidden', hidden);
		elements?.onScreenDarknessToken?.toggleClass('roof-hidden', hidden);
	}

	let isAoeTokenSelected = false;
	const noSelectedTokensWithVision = window.DM && forSelTokens((token)=>{
		isAoeTokenSelected = isAoeTokenSelected || token.isAoe();
		return token.options.auraislight
	}) == 0;
	if((window.DM && !window.SelectedTokenVision) || noSelectedTokensWithVision){

		document.querySelectorAll('.token').forEach(el => el.classList.remove('notVisible'));
		document.querySelectorAll('.door-button').forEach(el => el.classList.remove('notVisible'));
		if(window.SelectedTokenVision == true && noSelectedTokensWithVision && window.CURRENTLY_SELECTED_TOKENS.length>0 && !isAoeTokenSelected){
			document.querySelectorAll('.vision>.aura-element').forEach(el => el.classList.add('notVisible'));
			document.querySelectorAll('.aura-element.islight').forEach(el => el.classList.remove('notVisible'));
		} else{
			document.querySelectorAll('.aura-element').forEach(el => el.classList.remove('notVisible'));
		}
		

		return;
	}
	if(!window.walls){
		console.warn("Token visibility check called before walls loaded");
		return;
	}


	const hideIds = new Set();
	const showTokenIds = new Set();
	const showAuraIds = new Set();
	const showDoors = new Set();
	const hideDoors = new Set();
	const dmSelectedTokens = new Set();

	const addElementsToSet = (target, elementSet) => {
		if (!target) return;
		target.get().forEach(el => elementSet.add(el));
	};

	if(window.fogCanvas == undefined){
		window.fogCanvas = document.getElementById('fog_overlay');
		window.fogContext = window.fogCanvas.getContext('2d');
	}
	const fogCanvas = window.fogCanvas;
	const fogContext = window.fogContext;

	const lightCanvas = window.lightInLos;
	let lightContext = window.lightInLosContext;

	
	
	let playerTokenHasVision;
	const tokenObjectValues = Object.values(window.TOKEN_OBJECTS);
	const aPlayerToken = tokenObjectValues.some(d => d.options.id.startsWith('/profile'));
	const playerTokenWithVisionEnabled = aPlayerToken == true && (window.TOKEN_OBJECTS[playerTokenId]?.options?.auraislight === true || (playerTokenId === undefined && tokenObjectValues.some(d => d.options.id.startsWith('/profile') && d.options.auraislight == true)));
	const sharedVisionToken = tokenObjectValues.some(d => d.options.share_vision !== undefined && (d.options.share_vision === true || d.options.share_vision == window.myUser || (d.options.share_vision != false && is_spectator_page())) && d.options.auraislight == true);



	if (((playerTokenWithVisionEnabled || sharedVisionToken) && (window.walls.length > 4 || window.CURRENT_SCENE_DATA.darkness_filter > 0)) || (playerTokenId !== undefined && window.TOKEN_OBJECTS[playerTokenId].options.auraislight === true))
		playerTokenHasVision = true
	else
		playerTokenHasVision = false;

	const offScreenCanvas = window.offScreenCombine;
	const offScreenCtx = window.offScreenCombineContext;
	offScreenCtx.globalCompositeOperation = 'source-over';
	if ((window.DM || playerTokenHasVision || sharedVisionToken == true) && window.CURRENT_SCENE_DATA.disableSceneVision != 1){
		offScreenCtx.clearRect(0, 0, offScreenCanvas.width, offScreenCanvas.height);
		offScreenCtx.drawImage(lightCanvas, 0, 0);	
	} else if (aPlayerToken == true || sharedVisionToken == true || window.CURRENT_SCENE_DATA.disableSceneVision == 1){
		offScreenCtx.fillStyle = 'rgba(255, 255, 255 , 1)';
		offScreenCtx.fillRect(0, 0, offScreenCanvas.width, offScreenCanvas.height)
	} else{
		offScreenCtx.clearRect(0, 0, offScreenCanvas.width, offScreenCanvas.height);
	}

	const truesightAuraExists = document.querySelector('.aura-element-container-clip.truesight') !== null;

	let truesightContext;
	let truesightData;
	if (truesightAuraExists){
		offScreenCtx.drawImage(truesightCanvas, 0, 0);
		truesightContext = window.truesightCanvas.getContext('2d');
		truesightData = truesightContext.getImageData(0, 0, window.truesightCanvas.width, window.truesightCanvas.height);
	}

	offScreenCtx.globalCompositeOperation = 'destination-out';
	offScreenCtx.drawImage(fogCanvas, 0, 0);

	const offscreenImageData = offScreenCtx.getImageData(0, 0, offScreenCanvas.width, offScreenCanvas.height);
	const fogImageData = tokens.some(token => token.options.tokenStyleSelect === 'roof')
		? fogContext.getImageData(0, 0, fogCanvas.width, fogCanvas.height) : undefined;

	for (let id in window.TOKEN_OBJECTS) {
		if(window.TOKEN_OBJECTS[id].options.combatGroupToken || window.TOKEN_OBJECTS[id].options.type != undefined)
			continue;
		
		const auraSelector = window.ON_SCREEN_TOKENS[id].onScreenAura;
		const tokenSelector = window.ON_SCREEN_TOKENS[id].onScreenToken;
		const darknessTokenSelector = window.ON_SCREEN_TOKENS[id].onScreenDarknessToken;
		
		const isSelected = window.CURRENTLY_SELECTED_TOKENS.includes(id);

		const sharedVision = (playerTokenId == id ||  window.TOKEN_OBJECTS[id].options.share_vision == true || window.TOKEN_OBJECTS[id].options.share_vision == window.myUser);

		const hideThisTokenInFogOrDarkness = window.TOKEN_OBJECTS[id].options.tokenStyleSelect === 'roof' || window.TOKEN_OBJECTS[id].options.revealInFog !== true; //we want to hide this token in fog or darkness
		
		const inVisibleLight = (window.TOKEN_OBJECTS[id].options.tokenStyleSelect !== 'roof' && sharedVision && (!window.SelectedTokenVision || window.CURRENTLY_SELECTED_TOKENS.length == 0 || isSelected)) || in_fog_or_dark_image_data(id, offscreenImageData, fogImageData) === false; // this token is not in fog or darkness and not the players token

		const dmSelected = window.DM === true && isSelected;

		const showThisPlayerToken = window.TOKEN_OBJECTS[id].options.itemType === 'pc' && window.DM !== true && playerTokenId === undefined //show this token when logged in as a player without your own token

		const hideInvisible = dmSelected !== true && window.TOKEN_OBJECTS[id].options.conditions.some(d=> d.name == 'Invisible') && !sharedVision


		let inTruesight = false;
		if(window.TOKEN_OBJECTS[id].options.hidden !== true && window.TOKEN_OBJECTS[id].conditions.includes('Invisible') && truesightAuraExists){
			inTruesight = is_token_under_truesight_aura(id, truesightData);
		}

		if (showThisPlayerToken !== true && ((hideThisTokenInFogOrDarkness === true && inVisibleLight !== true && dmSelected !== true) || (window.TOKEN_OBJECTS[id].options.hidden === true && inTruesight !== true && dmSelected !== true) || (hideInvisible === true && inTruesight !== true))) {
			addElementsToSet(tokenSelector, hideIds);
			addElementsToSet(auraSelector, hideIds);
			addElementsToSet(darknessTokenSelector, hideIds);
		}   
		else if (window.TOKEN_OBJECTS[id].options.hidden !== true || inTruesight === true) {
			addElementsToSet(tokenSelector, showTokenIds);
			addElementsToSet(darknessTokenSelector, showTokenIds);
			if(window.TOKEN_OBJECTS[id].options.hideaura !== true || id === playerTokenId)
				addElementsToSet(auraSelector, showAuraIds);
		}else if(dmSelected === true){
			addElementsToSet(tokenSelector, dmSelectedTokens);
			addElementsToSet(darknessTokenSelector, dmSelectedTokens);
		}
	}

	document.querySelectorAll('.door-button').forEach(door => {
		const inVisibleLight = (is_door_in_visible_light(door, offscreenImageData) === true);
		if (!inVisibleLight || door.classList.contains('secret')) {
			hideDoors.add(door);
		} else {
			showDoors.add(door);
		}
	});

	hideIds.forEach(el => el.classList.add('notVisible'));
	showTokenIds.forEach(el => {
		el.style.opacity = '1';
		el.classList.remove('notVisible');
	});
	showAuraIds.forEach(el => el.classList.remove('notVisible'));
	dmSelectedTokens.forEach(el => el.style.display = 'flex');

	showDoors.forEach(el => el.classList.remove('notVisible'));
	hideDoors.forEach(el => el.classList.add('notVisible'));
}

function circle2(a, b) {
	let R = a.r,
		r = b.r,
		dx = b.x - a.x,
		dy = b.y - a.y,
		d = Math.sqrt(dx * dx + dy * dy),
		x = (d * d - r * r + R * R) / (2 * d),
		y = Math.sqrt(R * R - x * x);
	dx /= d;
	dy /= d;
	return [
		[a.x + dx * x - dy * y, a.y + dy * x + dx * y],
		[a.x + dx * x + dy * y, a.y + dy * x - dx * y]
	];
}

function circle_intersection(x0, y0, r0, x1, y1, r1) {
	let a, dx, dy, d, h, rx, ry;
	let x2, y2;

	/* dx and dy are the vertical and horizontal distances between
	 * the circle centers.
	 */
	dx = x1 - x0;
	dy = y1 - y0;

	/* Determine the straight-line distance between the centers. */
	d = Math.sqrt((dy * dy) + (dx * dx));

	/* Check for solvability. */
	if (d > (r0 + r1)) {
		/* no solution. circles do not intersect. */
		return false;
	}
	if (d < Math.abs(r0 - r1)) {
		/* no solution. one circle is contained in the other */
		return false;
	}

	/* 'point 2' is the point where the line through the circle
	 * intersection points crosses the line between the circle
	 * centers.
	 */

	/* Determine the distance from point 0 to point 2. */
	a = ((r0 * r0) - (r1 * r1) + (d * d)) / (2.0 * d);

	/* Determine the coordinates of point 2. */
	x2 = x0 + (dx * a / d);
	y2 = y0 + (dy * a / d);

	/* Determine the distance from point 2 to either of the
	 * intersection points.
	 */
	h = Math.sqrt((r0 * r0) - (a * a));

	/* Now determine the offsets of the intersection points from
	 * point 2.
	 */
	rx = -dy * (h / d);
	ry = dx * (h / d);

	/* Determine the absolute intersection points. */
	let xi = x2 + rx;
	let xi_prime = x2 - rx;
	let yi = y2 + ry;
	let yi_prime = y2 - ry;

	return [xi, xi_prime, yi, yi_prime];
}

function midPointBtw(p1, p2) {
  return {
    x: p1.x + (p2.x - p1.x) / 2,
    y: p1.y + (p2.y - p1.y) / 2

  };
}

function clear_grid(){
	draw_svg_grid("0");
}

function redraw_alphanum_grid(){

	$('.alphaNumGrid').remove();
	if (window.CURRENT_SCENE_DATA.alphaNumGrid != '1')
		return;
	const getAlphaLabel = function(n) {
		let label = "";
		while (n > 0) {
			let remainder = (n - 1) % 26;
			label = String.fromCharCode(65 + remainder) + label;
			n = Math.floor((n - 1) / 26);
		}
		return label;
	}

	let { hpps, vpps, offsetx, offsety, scale_factor, width, height } = window.CURRENT_SCENE_DATA;
	
	const horizontalSvg = $(`<svg class='alphaNumGrid' width="${width * scale_factor}" height="${vpps}" viewBox="0 0 ${width * scale_factor} ${vpps}" style="opacity:1; position:absolute; z-index: 500; pointer-events:none;"></svg>`);
	const verticalSvg = $(`<svg class='alphaNumGrid' width="${hpps}" height="${height * scale_factor}" viewBox="0 0 ${hpps} ${height * scale_factor}" style="opacity:1; position:absolute; z-index: 500; pointer-events:none;"></svg>`);



	if (!window.CURRENT_SCENE_DATA.gridType || window.CURRENT_SCENE_DATA.gridType==1){
		const numGridWide = Math.ceil((width + offsetx) * scale_factor / hpps);
		const numGridHigh = Math.ceil((height + offsety) * scale_factor / vpps);
		horizontalSvg.css({
			'--stroke-width': `${hpps / 10}`,
			'--font-size': `${hpps / 2}px`
		})
		verticalSvg.css({
			'--stroke-width': `${vpps / 10}`,
			'--font-size': `${vpps / 2}px`
		})
		for (let i = 1; i < numGridWide; i++) {
			const textLine = `<text x='${(i * hpps) + hpps / 2 + offsetx - hpps * (Math.ceil(offsetx / hpps))}' y='50%'><tspan>${getAlphaLabel(i)}</tspan></text>`;
			horizontalSvg[0].innerHTML += textLine;
		}
		for (let i = 1; i < numGridHigh; i++) {
			const textLine = `<text x='50%' y='${(i * vpps) + vpps / 2 + offsety - vpps * (Math.ceil(offsety / vpps))}'><tspan>${i}</tspan></text>`;
			verticalSvg[0].innerHTML += textLine;
		}

	} else if (window.CURRENT_SCENE_DATA.gridType == 2 || window.CURRENT_SCENE_DATA.gridType == 3){
		const [hpps, vpps] = grid_size(false, false); //grid units
		horizontalSvg.attr('height', vpps);
		verticalSvg.attr('width', hpps);
		horizontalSvg.attr('viewBox', `0 0 ${width * scale_factor} ${vpps}`);
		verticalSvg.attr('viewBox', `0 0 ${hpps} ${height * scale_factor}`);
		/* Enable if we want half ticks for offset
		if (window.CURRENT_SCENE_DATA.gridType == 2){
			hpps = hpps / 2;
		}
		else if(window.CURRENT_SCENE_DATA.gridType == 3){
			vpps = vpps / 2;
		}
		*/
		horizontalSvg.css({
			'--stroke-width': `${hpps / 10}`,
			'--font-size': `${hpps / 2}px`
		})
		verticalSvg.css({
			'--stroke-width': `${vpps / 10}`,
			'--font-size': `${vpps / 2}px`
		})
		const numGridWide = Math.ceil((width + offsetx) * scale_factor / hpps);
		const numGridHigh = Math.ceil((height + offsety) * scale_factor / vpps);
	
		
		for (let i = 1; i < numGridWide; i++) {
			const textLine = `<text x='${(i * hpps) + (offsetx % hpps) }' y='50%'><tspan>${getAlphaLabel(i)}</tspan></text>`;
			horizontalSvg[0].innerHTML += textLine;
		}
		for (let i = 1; i < numGridHigh; i++) {
			const textLine = `<text x='50%' y='${(i * vpps) + (offsety % vpps) }'><tspan>${i}</tspan></text>`;
			verticalSvg[0].innerHTML += textLine;
		}
	}


	$('#VTT').append(horizontalSvg, verticalSvg);
}


const sr3 = Math.sqrt(3);
const hexDeltas = [[sr3/2, 0.5],[-sr3/2, 0.5],[-sr3/2, -0.5],[sr3/2, -0.5],[0, 1],[0, -1]];	
// type: 3 = flat-top, 2 = pointy top; size = long hex radius
// adjx/y scaleAdjustment
// uses transform to cubic coord system
function closestHexCenter(type, size, x, y, offsetx, offsety, allowCenter_unused) {
    x = (x - offsetx); //subtract out before transform - add back later
    y = (y - offsety);
    let q, r, retX, retY;
    if(type === '3') {
	    q = (2/3 * x) / size;
	    r = (-1/3 * x + sr3/3 * y) / size;
    } else {
	    q = (sr3/3 * x - 1/3 * y) / size;
	    r = (2/3 * y) / size;
    }
    const s = -q - r;
    let rx = Math.round(q);
    let ry = Math.round(r);
    const rz = Math.round(s);
    const x_diff = Math.abs(rx - q);
    const y_diff = Math.abs(ry - r);
    const z_diff = Math.abs(rz - s);
    if (x_diff > y_diff && x_diff > z_diff) {
        rx = -ry - rz;
    } else if (y_diff > z_diff) {
        ry = -rx - rz;
    }
    if(type === '3') {
            retX = size * 3/2 * rx;
            retY = size * sr3 * (rx/2 + ry);
    } else {
            retX = size * sr3 * (rx + ry/2);
	    retY = size * 3/2 * ry;
    }
    return [retX + offsetx, retY + offsety]
}

// type: 3 = flat-top, 2 = pointy top; size = long hex radius
function closestHexVertex(type, size, x, y, offsetx = 0, offsety = 0, allowCenter = false) {
	//which vertex is closest (including center if allowed) - closest center - then vertex
	const [cx, cy] = closestHexCenter(type, size, x, y, offsetx, offsety);
	let dist = allowCenter ? ((x-cx)**2 + (y-cy)**2) : undefined;
	return hexDeltas.reduce((prev,[dx,dy]) => {
		//flip/flop x/y for rotated grid ( could optimize by quadrant, but not worth it )
		const pt = type === '2' ? [cx+dx*size,cy+dy*size] : [cx+dy*size,cy+dx*size];
		const newdist = (x-pt[0])**2 + (y-pt[1])**2;
		if(dist === undefined || newdist < dist) {
			dist = newdist;
			return pt;
		} else {
			return prev;
		}}, [cx, cy]);
}

function getCurrentClosestHex(x, y, vertex=false, allowCenter=false) {
	const scene = window.CURRENT_SCENE_DATA;
	const hexSize = scene.hpps / 1.5; // long radius; hpps = vpps by avtt convention
	//subtle: adjust x before and after finding points
	const adjx = scene.scaleAdjustment?.x || 1;
	const adjy = scene.scaleAdjustment?.y || 1;
	const ret = (vertex ? closestHexVertex : closestHexCenter) (scene.gridType, hexSize,
								    x/adjx, y/adjy, scene.offsetx, scene.offsety,
								    allowCenter);
	return [ret[0]*adjx,ret[1]*adjy];
}

// make a tile grid suitable for a CSS background pattern
function svg_tile(type = '1', xs = 100, ys = 100, color = 'black', lineWidth = 5, dash = []) {
	if (type == '1')
		lineWidth = lineWidth/2;
	const strokeAttr = `fill="none" stroke="${color}" stroke-width="${lineWidth}" vector-effect="non-scaling-stroke" stroke-linecap="square" stroke-linejoin="bevel" ${dash ? 'stroke-dasharray="' + dash.join(',')+ '"': ''}`;
	const svg = ((type == '1') ? // Rectangular Grid
        `<svg xmlns="http://www.w3.org/2000/svg" width="${xs}" height="${ys}" overflow="visible">
            <path d="M 0 0 L 0 ${ys} ${xs} ${ys} ${xs} 0 0 0" ${strokeAttr}/>
        </svg>` 
        : (type == '2') ? // (Pointy Top, Vertical Sides)
			`<svg xmlns="http://www.w3.org/2000/svg" width="${xs}" height="${ys*1.5}" overflow="visible">
            <path d="M ${xs} ${ys/4} L ${xs/2} 0 L 0 ${ys/4} L 0 ${ys*3/4} L ${xs/2} ${ys} L ${xs} ${ys*3/4} L ${xs} ${ys/4} M ${xs/2} ${ys} L ${xs/2} ${ys*1.5} Z" ${strokeAttr}/>
        </svg>` 
        : // (Flat Top, Pointy Sides)
			`<svg xmlns="http://www.w3.org/2000/svg" width="${xs*1.5}" height="${ys}" overflow="visible">
            <path d="M ${xs/4} ${ys} L 0 ${ys/2} L ${xs/4} 0 L ${xs*3/4} 0 L ${xs} ${ys/2} L ${xs*3/4} ${ys} L ${xs/4} ${ys} M ${xs} ${ys/2} L ${xs*1.5} ${ys/2} Z" ${strokeAttr}/>
        </svg>`
		).replace(/\s+/g, ' ').trim();
    return "data:image/svg+xml;base64," + btoa(svg);
}

function draw_svg_grid(type=null, hpps=null, vpps=null, offsetX=null, offsetY=null, color=null, lineWidth=null, subdivide=null, dash=[]) {
	const scene = window.CURRENT_SCENE_DATA;
	const gridUnder = $('#grid_svg_underlay');
	const gridOver = $('#grid_svg_overlay');	
	if(type === "0") { //hack for clear grid
		gridUnder.css('display', 'none');
		$("#VTT").css('--grid-overlay-on', 'none');
		return;
	}
	const gridType = scene.gridType;
	const scale = scene.scale_factor
	//pps for hex - hex radius is (pps / 1.5)
	hpps = hpps || scene.hpps;
	vpps = vpps || scene.vpps;	
	const adjx = gridType == 1 ? 1 : (scene.scaleAdjustment?.x || 1);
	const adjy = gridType == 1 ? 1 : (scene.scaleAdjustment?.y || 1);
	let startX = (offsetX || scene.offsetx) * adjx / scale;
	let startY = (offsetY || scene.offsety) * adjy / scale;
	if(gridType == 2) {
		scene.hpps = hpps = vpps;  //hpps and vpps need to be set correctly one the scene for most other things we can't remove this
	} else if(gridType == 3) {
		scene.vpps = vpps = hpps;
	}
	
	const xs = hpps / ((gridType == 1) ? 1 : 0.75) * (gridType == 2 ? (sr3/2) : 1) * adjx / scale;
	const ys = vpps / ((gridType == 1) ? 1 : 0.75) * (gridType == 3 ? (sr3/2) : 1) * adjy / scale;
	let submult = 1;
	if(gridType != 1) {
		startX -= xs/2;
		startY -= ys/2;
	} else {
		if(!subdivide) subdivide = scene.grid_subdivided;
		if(subdivide && subdivide !== '0') submult = parseInt(window.CURRENT_SCENE_DATA.fpsq) / 5; // we divide into 5 ft squares
	}
	let strokeWidth = lineWidth || scene.grid_line_width;
	strokeWidth = Math.max(strokeWidth / window.ZOOM / scale, strokeWidth); // fix disappearing lines on zoom due rendering pixel averages
	const gridImage = svg_tile(gridType, xs*submult, ys*submult,
			    color || scene.grid_color,
		        strokeWidth, dash);

	const tilex = gridType == 3 ? 1.5 : 1;
	const tiley = gridType == 2 ? 1.5 : 1; //adjust for next row/col extra hex fill line

	const bk = {
		'background-image': "url(" + gridImage +")",
		'background-size': `${xs * tilex}px ${ys * tiley}px`,
		'background-position-x': startX,
		'background-position-y': startY
	}
	gridOver.css(bk);
	gridUnder.css(bk);
	grid_overlay_update(scene.grid, scene.gridOver);
}

function grid_overlay_update(grid, gridOver) {
	//grid renders into 2 elements (below darkness&fog and above)
	// .grid - global visibility control
	// .gridOver - grid overlay control:
	// 0=under darkness/fog grid 1=over darkness/fog grid 
	$('#grid_svg_underlay').css('display', (grid != '0' && gridOver == 0) ? 'block' : 'none');
	$("#VTT").css('--grid-overlay-on', grid != '0' && gridOver == 1 ? 'block' : 'none');
}

//returns current [width,height] of grid (including hex)
function grid_size(scaled = false, adjusted = false) {
	const scene = window.CURRENT_SCENE_DATA;
	const hexadj_constant = sr3 / 1.5; //1.155...
	const xhex = (scene.gridType == 2) ? hexadj_constant : 1;
	const yhex = (scene.gridType == 3) ? hexadj_constant : 1;
	const scale = scaled ? scene.scale_factor : 1;
	const adjx = ((adjusted ? scene.scaleAdjustment?.x : 1) || 1) / scale * xhex;
	const adjy = ((adjusted ? scene.scaleAdjustment?.y : 1) || 1) / scale * yhex;
	return [scene.hpps * adjx, scene.vpps * adjy];
}

function redraw_grid(hpps=null, vpps=null, offsetX=null, offsetY=null, color=null, lineWidth=null, subdivide=null, dash=[]){
	hide_wizarding_box();
	clear_grid();
	draw_svg_grid(null, hpps, vpps, offsetX, offsetY, color, lineWidth, subdivide, dash);	
}

function draw_select_box(x0, y0, w, h, inside=false, selbox=false, group=false, aoeRotate=false) {
	const sf = window.CURRENT_SCENE_DATA.scale_factor || 1.0;
	
	const rg1 = document.getElementById('rot-grab');
	const rg2 = document.getElementById('group-rot-grab');
	const transform = `translate(${x0 / sf}, ${y0 / sf}) scale(${w / sf}, ${h / sf})`;
	
	// ++
	// Check later: bug on some browser but not others?
	// would like to apply to enclosing <g> but is "blurry" for some reason:
	// document.getElementById('dragbox-region').setAttribute('transform', transform);
	// However applying to individual paths works:
	document.getElementById('dragbox-rect1').setAttribute('transform',transform);
	document.getElementById('dragbox-rect2').setAttribute('transform',transform);
	document.getElementById('selbox-rect').setAttribute('transform',transform);	
	
	// --

	document.getElementById('dragbox-rect')?.setAttribute('visibility', !selbox ? 'visible' : 'hidden');
	document.getElementById('selbox-rect')?.setAttribute('visibility', selbox ? 'visible' : 'hidden');
	//$("#dragbox").css("mix-blend-mode", selbox ? "" : "difference"); //helps with visibility
	if(selbox) {
		if(group || aoeRotate) {
			const aoeSvg = document.getElementById('aoeRotateSvg');
			const regSvg = document.getElementById('groupRotateSvg');
			rg2.setAttribute('transform', `translate(${(x0+w) / sf}, ${y0 / sf})`);
			rg2.setAttribute('visibility','visible');
			aoeSvg.setAttribute('visibility', aoeRotate ? 'visible' : 'hidden');
			regSvg.setAttribute('visibility', !aoeRotate ? 'visible' : 'hidden');
		} else {
			rg2.setAttribute('visibility','hidden');
		}
		rg1.setAttribute('transform', `translate(${(x0+w/2) / sf}, ${y0 / sf})`);
		rg1.setAttribute('visibility','visible');			    
	} else {
		rg1.setAttribute('visibility','hidden');
	}
}
function hide_select_box() {
	document.getElementById('dragbox-rect')?.setAttribute('visibility', 'hidden');
	document.getElementById('selbox-rect')?.setAttribute('visibility', 'hidden');
	document.getElementById('rot-grab')?.setAttribute('visibility', 'hidden');
	document.getElementById('group-rot-grab')?.setAttribute('visibility', 'hidden');
	document.getElementById('aoeRotateSvg')?.setAttribute('visibility', 'hidden');
	document.getElementById('groupRotateSvg')?.setAttribute('visibility', 'hidden');
}
		
function hide_wizarding_box() {
	const grid = document.getElementById('wizbox-grid');
	const hex = document.getElementById('wizbox-hex');	
	if(grid) grid.setAttribute('visibility', 'hidden');
	if(hex) hex.setAttribute('visibility', 'hidden');
}
function draw_wizarding_box() {
	const scene = window.CURRENT_SCENE_DATA;
	const svg = document.getElementById("wizbox");
	if(!svg) return;
	let al1 = {
		x: (parseInt($("#aligner1").css("left")) + 29)/scene.scale_factor,
		y: (parseInt($("#aligner1").css("top")) + 29)/scene.scale_factor,
	};

	let al2 = {
		x: (parseInt($("#aligner2").css("left")) + 29)/scene.scale_factor,
		y: (parseInt($("#aligner2").css("top")) + 29)/scene.scale_factor,
	};
	const grid = document.getElementById('wizbox-grid');
	const hex = document.getElementById('wizbox-hex');	
	if($('#gridType input:checked').val() == 1){
		hex.setAttribute('visibility', 'hidden');
		const width = al2.x - al1.x;
		const height = al2.y - al1.y;
		grid.setAttribute('transform', `translate(${al1.x}, ${al1.y}) scale(${width}, ${height})`);
		grid.setAttribute('visibility', 'visible');
	} else {
		const hexedge = Math.abs(al2.y - al1.y) / 3;
		const rotate = $('#gridType input:checked').val() == 3 ? 90 : 0;
		const adjx = scene.scaleAdjustment?.x || 1.0;
		const adjy = scene.scaleAdjustment?.y || 1.0;
		//todo deal with translate for adjx/adjy
		grid.setAttribute('visibility', 'hidden');
		hex.setAttribute('transform', `translate(${al1.x * adjx}, ${al1.y * adjy}) scale(${hexedge*adjx}, ${hexedge*adjy}) rotate(${rotate})`);
		hex.setAttribute('visibility', 'visible');
	}
}

function ctxScale(canvasid,  w, h, doNotScale=false){
	let canvas = document.getElementById(canvasid);
	canvas.width = w;
  	canvas.height = h;
  	if (!doNotScale) {
		$(canvas).css({
			'transform-origin': 'top left',
			'transform': 'scale(var(--scene-scale))'
		});
	}
	return canvas;
}


function set_darkness_background(brightnessPercent) {
	const channel = Math.max(0, Math.min(100, brightnessPercent));
	$('#VTT').css('--darkness-color', `rgb(${channel}%, ${channel}%, ${channel}%)`);
}

function reset_canvas(apply_zoom=true) {
	const sceneMapWidth = $("#scene_map").width();
	const sceneMapHeight = $("#scene_map").height();

	if (!sceneMapWidth || !sceneMapHeight) {
		showErrorMessage("Error loading scene.", `<p>Possible issues:</p>• The scene map link may be blank<br>• If using a video map ensure the "video map" toggle is enabled<br>• The file may not be publicly accessible (check share settings on host)<br>• The host may have rate limits on file access`);
		set_default_vttwrapper_size();
		$('#loadingStyles').remove();
		$('.import-loading-indicator').remove();
		remove_loading_overlay();
		delete window.LOADING;
		return false;
	}
	const iconWrapper = $("#youtube_controls_button .ddbc-tab-options__header-heading");
	if (iconWrapper?.hasClass('ddbc-tab-options__header-heading--is-active') && iconWrapper?.css('visibility') !== 'hidden') {
		$('#scene_map_container canvas, #capture_mouse').css('pointer-events', 'none');
	} else {
		$('#scene_map_container canvas, #capture_mouse').css('pointer-events', '');
	}

	$('#darkness_layer').css({"width": sceneMapWidth, "height": sceneMapHeight});
	$("#scene_map_container").css({"width": sceneMapWidth, "height": sceneMapHeight});
	// grid overlay css tiling needs a container to fill that matches map
	$("#grid_svg_overlay_container").css({"width": sceneMapWidth, "height": sceneMapHeight});
	$("#dragbox, #rotDragbox, #capture_mouse").css({"width": sceneMapWidth, "height": sceneMapHeight});
	ctxScale('peer_overlay', sceneMapWidth, sceneMapHeight);
	ctxScale('temp_overlay', sceneMapWidth, sceneMapHeight, true);
	const tokenWallPreviewCanvas = document.getElementById('token_wall_preview');
	if (tokenWallPreviewCanvas) {
		ctxScale('token_wall_preview', sceneMapWidth, sceneMapHeight, true);
		if (window.drawingTokenWallTokenId && window.drawingTokenPolygonOption === 'tokenWallPoly')
			drawTokenWallPreview(window.drawingTokenWallTokenId);
		else
			clearTokenWallPreview();
	}
	ctxScale('draw_overlay_under_fog_darkness', sceneMapWidth, sceneMapHeight, true);
	ctxScale('fog_overlay', sceneMapWidth, sceneMapHeight, true);
	ctxScale('draw_overlay', sceneMapWidth, sceneMapHeight, true);
	ctxScale('walls_layer', sceneMapWidth, sceneMapHeight, true);
	ctxScale('elev_overlay', sceneMapWidth, sceneMapHeight, true);

	window.WeatherOverlay?.setSize(sceneMapWidth, sceneMapHeight);

	let canvas = document.getElementById('raycastingCanvas');
	canvas.width = sceneMapWidth;
  	canvas.height = sceneMapHeight;

  	canvas = document.getElementById('light_overlay');
	canvas.width = sceneMapWidth;
  	canvas.height = sceneMapHeight;

	$("#text_div").css({"width": sceneMapWidth * window.CURRENT_SCENE_DATA.scale_factor,  "height": sceneMapHeight * window.CURRENT_SCENE_DATA.scale_factor});

	if (!window.FOG_OF_WAR) {
		const canvas = document.getElementById("fog_overlay");
		canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
		return true;
	}

	setVisionLightOffscreenCanvas(); //adding this here as it was previously being done every fill causing webgl issues
	redraw_light_walls();
	redraw_drawings();
	redraw_drawn_light();
	redraw_fog();
	redraw_elev();
	set_weather_size(sceneMapWidth, sceneMapHeight);


	window.temp_canvas = document.getElementById("temp_overlay");
	window.temp_context = window.temp_canvas.getContext("2d");
	if (window.CURRENT_SCENE_DATA && window.CURRENT_SCENE_DATA.hpps > 10 && window.CURRENT_SCENE_DATA.vpps > 10) {
		//alert(window.CURRENT_SCENE_DATA.hpps + " "+ window.CURRENT_SCENE_DATA.vpps);
		$("#VTT").css("--scene-scale", window.WIZARDING ? 1 : window.CURRENT_SCENE_DATA.scale_factor);

		startX = Math.round(window.CURRENT_SCENE_DATA.offsetx);
		startY = Math.round(window.CURRENT_SCENE_DATA.offsety);

		//alert(startX+ " "+startY);
		if (window.WIZARDING) {
			draw_wizarding_box();
		} else {
			redraw_grid();
			redraw_alphanum_grid();
		}
		//alert('sopravvissuto');
	}
	else {
		clear_grid();
	}
	if(apply_zoom)
		apply_zoom_from_storage();
	redraw_text();
	return true;
}
function check_darkness_value(){
	
	let selectedTokens = $('#tokens .tokenselected:not(.isAoe)');
	let playerTokenId = $(`.token[data-id*='${window.PLAYER_ID}']`).attr("data-id");
	let darknessfilter = (window.CURRENT_SCENE_DATA.darkness_filter != undefined) ? window.CURRENT_SCENE_DATA.darkness_filter : 0;
	let darknessPercent = window.DM ? Math.max(40, 100 - parseInt(darknessfilter)) : 100 - parseInt(darknessfilter);
	$('#raycastingCanvas').css('visibility', '');

	let tokenHasSharedVision = false;
	const selectedTokensWithLight = forSelTokens((token) =>{
		if (!tokenHasSharedVision && (token.options.id.includes(window.PLAYER_ID) || window.DM || token.options.share_vision == true || token.options.share_vision == window.myUser || (token.options.share_vision && is_spectator_page()) || (playerTokenId == undefined && token.options.itemType == 'pc'))){
			tokenHasSharedVision = true;
		}
		return token.options.auraislight;
	})

	const rayCanvas = $('#raycastingCanvas');
	const lightContainer = $('#light_container');
	const exploredCanvas = $('#exploredCanvas');
	const fogCanvas = $('#fog_overlay')
	const outerLightContainer = $('#outer_light_container')
	if(selectedTokens.length>0){

		if ((window.SelectedTokenVision === true && tokenHasSharedVision && window.CURRENT_SCENE_DATA.disableSceneVision != 1)){
			if(window.CURRENT_SCENE_DATA.darkness_filter > 0){
				set_darkness_background(100 - window.CURRENT_SCENE_DATA.darkness_filter);
			}
			if(selectedTokensWithLight == 0){
				rayCanvas.css('opacity', '0');
			}else{
				rayCanvas.css('opacity', '1');
			}
	  		
		 	lightContainer.css({
	 			'opacity': '1'
	 		});

		 	exploredCanvas.css('opacity', '0');
			if(window.DM){
				fogCanvas.css('opacity', '1');
			}
	  	}
	  	else {
  		 	if(window.DM && darknessPercent < 40){
  		 		darknessPercent = 40;
  		 		rayCanvas.css('opacity', '0');
  		 	}
			else if (window.DM || window.CURRENT_SCENE_DATA.disableSceneVision != 1){
  		 		rayCanvas.css('opacity', '');
  		 	}
			else if (window.CURRENT_SCENE_DATA.disableSceneVision == 1) {
				rayCanvas.css('opacity', '0');
			}
			set_darkness_background(darknessPercent);
  		   	if(window.DM){
  		   		$("#light_container [id^='light_']").css('visibility', "visible");
				$(`.token`).toggleClass('notVisible', false);
  				$(`.door-button`).css('visibility', '');
				$(`.aura-element`).toggleClass('notVisible', false);
  		   	}
	  		if(!parseInt(window.CURRENT_SCENE_DATA.darkness_filter) && window.walls?.length>4){
			 	lightContainer.css({'opacity': '0.3'});
		  	}
		  	else{
		  		lightContainer.css({'opacity': ''});
  			}
  			exploredCanvas.css('opacity', '');
			if (window.DM) {
				fogCanvas.css('opacity', '0.5');
			}
  		}	
	}
	else {
		if((window.DM && darknessPercent < 40)){
			darknessPercent = 40;
			rayCanvas.css('opacity', '0');
		}
		else if (window.DM || window.CURRENT_SCENE_DATA.disableSceneVision != 1){
			rayCanvas.css('opacity', '');
		}
		else if (window.CURRENT_SCENE_DATA.disableSceneVision == 1){
			rayCanvas.css('opacity', '0');
		}
		

		if(!parseInt(darknessfilter) && window.walls?.length>4){
			outerLightContainer.css({
				'mix-blend-mode': 'unset',
				'background':  '#FFF',
				'opacity': '0.3'
			});
		} else{
			outerLightContainer.css({
				'mix-blend-mode': '',
				'background': '',
				'opacity': ''
			});
		}
		set_darkness_background(darknessPercent);
		if(!parseInt(window.CURRENT_SCENE_DATA.darkness_filter) && window.walls?.length>4){
			lightContainer.css({'opacity': '0.3'});
		}
		else{
			lightContainer.css({'opacity': ''});
		}
		exploredCanvas.css('opacity', '');
		if (window.DM) {
			fogCanvas.css('opacity', '0.5');
		}
		
  	}
}

function redraw_fog() {
	if (!window.FOG_OF_WAR)
		return;
	let canvas = document.getElementById("fog_overlay");
	let fogContext = canvas.getContext("2d");
	let fogStyle = "rgb(0, 0, 0)";


	let offscreenDraw = new OffscreenCanvas(canvas.width, canvas.height); 
	let ctx = offscreenDraw.getContext('2d');



	fogContext.clearRect(0, 0, canvas.width, canvas.height);

	ctx.fillStyle = fogStyle;
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	let wallCache = [];
	let allWalls = [];
	for (let i = 0; i < window.REVEALED.length; i++) {
		let d = window.REVEALED[i];
		let adjustedArray = [];
		let revealedScale = (d[6] != undefined) ? d[6]/window.CURRENT_SCENE_DATA.conversion : window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion;
		const revealedRatio = (revealedScale/window.CURRENT_SCENE_DATA.scale_factor);
		if (d.length == 4) { // SIMPLE CASE OF RECT TO REVEAL
			ctx.clearRect(d[0]/window.CURRENT_SCENE_DATA.scale_factor, d[1]/window.CURRENT_SCENE_DATA.scale_factor, d[2]/window.CURRENT_SCENE_DATA.scale_factor, d[3]/window.CURRENT_SCENE_DATA.scale_factor);
			continue;
		}
		if (d[5] == 0) { //REVEAL

			if (d[4] == 0) { // REVEAL SQUARE
				for(let adjusted = 0; adjusted < 4; adjusted++){
					adjustedArray[adjusted] = d[adjusted] / revealedRatio;
				}
				ctx.clearRect(adjustedArray[0]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[1]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[2]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[3]/window.CURRENT_SCENE_DATA.scale_factor);
			}
			if (d[4] == 1) { // REVEAL CIRCLE
				for(let adjusted = 0; adjusted < 3; adjusted++){
					adjustedArray[adjusted] = d[adjusted] / revealedRatio;
				}
				clearCircle(ctx, adjustedArray[0], adjustedArray[1], adjustedArray[2]);
			}
			if (d[4] == 2) {
				// reveal ALL!!!!!!!!!!
				ctx.clearRect(0, 0, $("#scene_map").width()*window.CURRENT_SCENE_DATA.scale_factor, $("#scene_map").height()*window.CURRENT_SCENE_DATA.scale_factor);
			}
			if (d[4] == 3) {
				// REVEAL POLYGON
				clearPolygon(ctx, d[0], d[6]/window.CURRENT_SCENE_DATA.conversion);
			}
			if (d[4] == 4) {
				for(let adjusted = 0; adjusted < 2; adjusted++){
					adjustedArray[adjusted] = d[adjusted] / (revealedScale);
				}
				// REVEAL BUCKET	
				if(wallCache.length == 0){					
					const darknessBoundarys = getDarknessBoundarys();
					const tokenWalls = getVisionBlockingTokenWalls();
					allWalls = [...window.walls, ...darknessBoundarys, ...tokenWalls];
					wallCache = buildWallCache(allWalls);
				}
						
				bucketFill(ctx, adjustedArray[0], adjustedArray[1], undefined, undefined, undefined, undefined, undefined, undefined, undefined, allWalls, wallCache);
			}
			if (d[4] == 5) {
				//HIDE 3 POINT RECT
				clear3PointRect(ctx, d[0], d[6]/window.CURRENT_SCENE_DATA.conversion);		
			}
			if(d[4] == 6){
				ctx.globalCompositeOperation = 'destination-out';
				drawBrushstroke(ctx, d[0], "#000", d[1], d[6]/window.CURRENT_SCENE_DATA.conversion);

				ctx.globalCompositeOperation = 'source-over';
			}
			if(d[4] == 7){
				ctx.globalCompositeOperation = 'destination-out';

				if(window.CURRENT_SCENE_DATA.gridType == '1'){
					for(let i=0; i<d[0].length; i++){
						ctx.clearRect(d[0][i][0]/window.CURRENT_SCENE_DATA.scale_factor/revealedRatio, d[0][i][1]/window.CURRENT_SCENE_DATA.scale_factor/revealedRatio, window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor, window.CURRENT_SCENE_DATA.vpps/window.CURRENT_SCENE_DATA.scale_factor);
					}
 				}
				else{
					ctx.fillStyle = "#000"
					ctx.scale(window.CURRENT_SCENE_DATA.scaleAdjustment.x, window.CURRENT_SCENE_DATA.scaleAdjustment.y)
	 				for(let i=0; i<d[0].length; i++){
	 					drawHexagon(ctx, d[0][i][0], d[0][i][1])
	 				}
					ctx.setTransform(1, 0, 0, 1, 0, 0);
	 			}
			

				ctx.globalCompositeOperation = 'source-over';
			}
		}
		if (d[5] == 1) { // HIDE
			if (d[4] == 0) { // HIDE SQUARE
				for(let adjusted = 0; adjusted < 4; adjusted++){
					adjustedArray[adjusted] = d[adjusted] / revealedRatio;
				}
				ctx.clearRect(adjustedArray[0]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[1]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[2]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[3]/window.CURRENT_SCENE_DATA.scale_factor);
				ctx.fillStyle = fogStyle;
				ctx.fillRect(adjustedArray[0]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[1]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[2]/window.CURRENT_SCENE_DATA.scale_factor, adjustedArray[3]/window.CURRENT_SCENE_DATA.scale_factor);
			}
			if (d[4] == 1) { // HIDE CIRCLE
				for(let adjusted = 0; adjusted < 3; adjusted++){
					adjustedArray[adjusted] = d[adjusted] / revealedRatio;
				}
				clearCircle(ctx, adjustedArray[0], adjustedArray[1], adjustedArray[2]);
				drawCircle(ctx, adjustedArray[0], adjustedArray[1], adjustedArray[2], fogStyle);
			}
			if (d[4] == 3) {
				// HIDE POLYGON
				clearPolygon(ctx, d[0], d[6]/window.CURRENT_SCENE_DATA.conversion, true);
				drawPolygon(ctx, d[0], fogStyle, undefined, undefined, undefined, undefined, d[6]/window.CURRENT_SCENE_DATA.conversion, true);
			
			}
			if (d[4] == 4) {
				for(let adjusted = 0; adjusted < 2; adjusted++){
					adjustedArray[adjusted] = d[adjusted] / (revealedScale);
				}
				if(wallCache.length == 0){					
					const darknessBoundarys = getDarknessBoundarys();
					const tokenWalls = getVisionBlockingTokenWalls();
					allWalls = [...window.walls, ...darknessBoundarys, ...tokenWalls];
					wallCache = buildWallCache(allWalls);
				}
				// HIDE BUCKET
				bucketFill(ctx, adjustedArray[0], adjustedArray[1], fogStyle, 1, false, undefined, undefined, undefined, undefined, allWalls, wallCache);			
			}
			if (d[4] == 5) {
				//HIDE 3 POINT RECT	
				draw3PointRect(ctx, d[0], fogStyle, undefined, undefined, undefined, undefined, d[6]/window.CURRENT_SCENE_DATA.conversion, true, false, true);		
			}
			if(d[4] == 6){
				ctx.globalCompositeOperation = 'destination-out';
				drawBrushstroke(ctx, d[0], "#000", d[1], d[6]/window.CURRENT_SCENE_DATA.conversion);				
				ctx.globalCompositeOperation = 'source-over';
				drawBrushstroke(ctx, d[0], fogStyle, d[1], d[6]/window.CURRENT_SCENE_DATA.conversion);
			}
			if(d[4] == 7){
				
				if(window.CURRENT_SCENE_DATA.gridType == '1'){
					for(let i=0; i<d[0].length; i++){
						ctx.clearRect(d[0][i][0]/window.CURRENT_SCENE_DATA.scale_factor/revealedRatio, d[0][i][1]/window.CURRENT_SCENE_DATA.scale_factor/revealedRatio, window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor, window.CURRENT_SCENE_DATA.vpps/window.CURRENT_SCENE_DATA.scale_factor);
					}
 				}
				else{
					ctx.globalCompositeOperation = 'destination-out';
	 				ctx.fillStyle = "#000000";
					ctx.scale(window.CURRENT_SCENE_DATA.scaleAdjustment.x, window.CURRENT_SCENE_DATA.scaleAdjustment.y)
	 				for(let i=0; i<d[0].length; i++){
	 					drawHexagon(ctx, d[0][i][0], d[0][i][1])
	 				}
					ctx.setTransform(1, 0, 0, 1, 0, 0);
	 			}				

				ctx.globalCompositeOperation = 'source-over';
				ctx.fillStyle = fogStyle;

				if(window.CURRENT_SCENE_DATA.gridType == '1'){
					for(let i=0; i<d[0].length; i++){
						drawRect(ctx, d[0][i][0]/revealedRatio, d[0][i][1]/revealedRatio, window.CURRENT_SCENE_DATA.hpps, window.CURRENT_SCENE_DATA.vpps);
					}
				}
				else{
					ctx.scale(window.CURRENT_SCENE_DATA.scaleAdjustment.x, window.CURRENT_SCENE_DATA.scaleAdjustment.y)
	 				for(let i=0; i<d[0].length; i++){
	 					drawHexagon(ctx, d[0][i][0], d[0][i][1])
	 				}
					ctx.setTransform(1, 0, 0, 1, 0, 0);
	 			}
			}
		}
	}
	fogContext.filter='blur(3px)'
	fogContext.drawImage(offscreenDraw, 0, 0); // draw to visible canvas only once so we render this once
}


/**
 * Redraws all text drawing types from window.DRAWINGS
 */
function redraw_text() {

	$('#text_div').empty();
	for(let drawing=0; drawing<window.DRAWINGS.length; drawing++){
		
		const [shape, x, y, width, height, text, font, stroke, rectColor, textid, scale, hidden] = window.DRAWINGS[drawing]

		if(shape == 'text' && textid == undefined){
			let newTextId = uuid();
			setScale = (window.CURRENT_SCENE_DATA.scale_factor == "") ? 1 : window.CURRENT_SCENE_DATA.scale_factor;
			window.DRAWINGS[drawing].push(rectColor);
			window.DRAWINGS[drawing].push(newTextId);
			window.DRAWINGS[drawing].push(setScale);
		}
		if(shape == 'text' && hidden == undefined){
			window.DRAWINGS[drawing].push(false);
		}
   		if(shape == 'text'){
   			let text_clone = $.extend(true, [], window.DRAWINGS[drawing]);
			draw_text(undefined, ...text_clone);	
		}
	}
}

function redraw_drawings() {

	let canvasAboveFog = document.getElementById("draw_overlay");
	let canvasBelowFog = document.getElementById("draw_overlay_under_fog_darkness");

	if (!canvasAboveFog?.width || !canvasBelowFog?.width || !canvasAboveFog?.height || !canvasBelowFog?.height) {
		const mapLink = window.DM && window.CURRENT_SCENE_DATA?.dm_map_usable ? window.CURRENT_SCENE_DATA.dm_map : window.CURRENT_SCENE_DATA?.player_map
		console.warn('Attempted draw without scene being loaded or missing image', mapLink)
		return;
	}

	let ctxAboveFog = canvasAboveFog.getContext("2d");
	ctxAboveFog.clearRect(0, 0, canvasAboveFog.width, canvasAboveFog.height);

	let ctxBelowFog = canvasBelowFog.getContext("2d");
	ctxBelowFog.clearRect(0, 0, canvasBelowFog.width, canvasBelowFog.height);

	const drawings = window.DRAWINGS.filter(d => !d[0].includes("text") && d[1] !==  "wall" && d[1] !== 'light' && d[1] !== 'elev')
		
	 

	let offscreenDrawAboveFog = new OffscreenCanvas(canvasAboveFog.width, canvasAboveFog.height);
	let offscreenContextAboveFog = offscreenDrawAboveFog.getContext('2d');
	let offscreenDrawBelowFog = new OffscreenCanvas(canvasBelowFog.width, canvasBelowFog.height);
	let offscreenContextBelowFog = offscreenDrawBelowFog.getContext('2d');

	offscreenDrawAboveFog.width = canvasAboveFog.width;
	offscreenDrawAboveFog.height = canvasAboveFog.height;
	offscreenDrawBelowFog.width = canvasBelowFog.width;
	offscreenDrawBelowFog.height = canvasBelowFog.height;
	let wallCache = [];
	let allWalls = [];
	for (let i = 0; i < drawings.length; i++) {
		let drawing_clone = $.extend(true, [], drawings[i]);
		let [shape, fill, color, x, y, width, height, lineWidth, scale, location, lineBlur] = drawing_clone;
		let isFilled = fill === 'filled';
		
		if(drawings[i][1] =='elev'){
		  let arr = window.elevHeights != undefined && Object.keys(window.elevHeights).length != 0 ? Object.values(window.elevHeights) : [50];
		  let max = Math.max(...arr) ;
		  let min = Math.min(...arr);
		  max = Math.max(Math.abs(min), max);

		  color = numToColor(color, 0.8, max);
		}

		// Will default to 'above fog' draw layer for existing drawings
		let targetCtx = location == 'below' ? offscreenContextBelowFog : offscreenContextAboveFog;

		if(fill == 'dot'){
			targetCtx.setLineDash([lineWidth, 3*lineWidth])
		}
		else if(fill == 'dash'){
			targetCtx.setLineDash([5*lineWidth, 5*lineWidth])
		}
		else{
			targetCtx.setLineDash([])
		}

		scale = (scale == undefined) ? window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion : scale/window.CURRENT_SCENE_DATA.conversion;
		let adjustedScale = scale/window.CURRENT_SCENE_DATA.scale_factor;

		if(shape == "eraser" || shape =="rect" || shape == "arc" || shape == "cone" || shape == "paint-bucket"){
			x = x / adjustedScale;
			y = y / adjustedScale;
			height = height / adjustedScale;
			width = width / adjustedScale;
		}


		if (lineBlur != undefined && shape != "paint-bucket") {		
			targetCtx.save();
			targetCtx.filter = `blur(${lineBlur}px)`;
		}
		
		if (shape == "eraser") {
			if (lineBlur != undefined) {
				targetCtx.globalCompositeOperation = 'destination-out';
				drawRect(targetCtx, x, y, width, height, '#000', true, 0);
			}
			else {
				targetCtx.clearRect(x / window.CURRENT_SCENE_DATA.scale_factor, y / window.CURRENT_SCENE_DATA.scale_factor, width / window.CURRENT_SCENE_DATA.scale_factor, height / window.CURRENT_SCENE_DATA.scale_factor);
			}
		}
		else if (shape == "rect") {
			drawRect(targetCtx,x, y, width, height, color, isFilled, lineWidth);
		}
		else if (shape == "arc") {
			const radius = width
			drawCircle(targetCtx,x, y, radius, color, isFilled, lineWidth);
		}
		else if (shape == "cone") {
			drawCone(targetCtx, x, y, width, height, color, isFilled, lineWidth);
		}
		else if (shape == "line") {
			drawLine(targetCtx,x, y, width, height, color, lineWidth, scale);		
		}
		else if (shape == "polygon") {
			drawPolygon(targetCtx,x, color, isFilled, lineWidth, undefined, undefined, scale);
			// ctx.stroke();
		}
		else if (shape == "brush") {
			drawBrushstroke(targetCtx, x, color, lineWidth, scale);
		}
		else if(shape == 'brush-arrow'){
			drawBrushArrow(targetCtx, x, color, lineWidth, scale, fill);
		}
		else if(shape == "paint-bucket"){
			if(wallCache.length == 0){					
				const darknessBoundarys = getDarknessBoundarys();
				const tokenWalls = getVisionBlockingTokenWalls();
				allWalls = [...window.walls, ...darknessBoundarys, ...tokenWalls];
				wallCache = buildWallCache(allWalls);
			}
			bucketFill(targetCtx, x/window.CURRENT_SCENE_DATA.scale_factor, y/window.CURRENT_SCENE_DATA.scale_factor, color, 1, true, undefined, undefined, lineBlur, undefined, allWalls, wallCache);
		}
		else if(shape == "3pointRect"){
		 	draw3PointRect(targetCtx, x, color, isFilled, lineWidth, undefined, undefined, scale);	
		}
		else if(shape == "3pointRound"){
		 	draw3PointRound(targetCtx, x, color, lineWidth, undefined, undefined, scale);	
		}
		if (lineBlur != undefined) {
			targetCtx.restore();
		}
	}

	ctxAboveFog.drawImage(offscreenDrawAboveFog, 0, 0); // draw to visible canvas only once so we render this once
	ctxBelowFog.drawImage(offscreenDrawBelowFog, 0, 0); // draw to visible canvas only once so we render this once
	
}
function redraw_elev(openLegened = false) {
	window.elevHeights = {};
	let canvas = document.getElementById("elev_overlay");
	let ctx = canvas.getContext("2d");
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	ctx.setLineDash([]);
	const showElevToggle = $('#show_elev').hasClass('button-enabled');
	const displayElev = $('#elev_button').hasClass('button-enabled') || showElevToggle == true
	if(displayElev){
		$('#elev_overlay').css('display', '');
	}
	else{
		$('#elev_overlay').css('display', 'none');
	}

	const drawings = window.DRAWINGS.filter(d => d[1] == 'elev')
		
	 

	let offscreenDraw = new OffscreenCanvas(canvas.width, canvas.height);
	let offscreenContext = offscreenDraw.getContext('2d');

	offscreenDraw.width = canvas.width;
	offscreenDraw.height = canvas.height;
	let elevColorArr = drawings.length > 0 ? drawings.map(d=> d[2]) : [50]
	let maxHeight = Math.max(...elevColorArr);
	let minHeight = Math.min(...elevColorArr);
	maxHeight = maxHeight == 0 && minHeight == 0 ? 50 : Math.max(Math.abs(minHeight), maxHeight);

	let wallCache = [];
	let allWalls = [];
	for (let i = 0; i < drawings.length; i++) {
		let drawing_clone = $.extend(true, [], drawings[i]);
		let [shape, fill, color, x, y, width, height, lineWidth, scale] = drawing_clone;
		fill = 'filled';
		let isFilled = true;
		
		let mapElev = color;

		color = numToColor(color, 1, maxHeight);
		
		window.elevHeights[color] = mapElev;


		if(fill == 'dot'){
			offscreenContext.setLineDash([lineWidth, 3*lineWidth])
		}
		else if(fill == 'dash'){
			offscreenContext.setLineDash([5*lineWidth, 5*lineWidth])
		}
		else{
			offscreenContext.setLineDash([])
		}

		scale = (scale == undefined) ? window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion : scale/window.CURRENT_SCENE_DATA.conversion;
		let adjustedScale = scale/window.CURRENT_SCENE_DATA.scale_factor;

		if(shape == "rect" || shape == "arc" || shape == "paint-bucket"){
			x = x / adjustedScale;
			y = y / adjustedScale;
			height = height / adjustedScale;
			width = width / adjustedScale;
		}
		if (shape == "rect") {
			offscreenContext.clearRect(x, y, width, height);
			drawRect(offscreenContext,x, y, width, height, color, isFilled, lineWidth);
		}
		if (shape == "arc") {
			const radius = width
			clearCircle(offscreenContext, x, y, radius);
			drawCircle(offscreenContext,x, y, radius, color, isFilled, lineWidth);
		}
		if (shape == "polygon") {
			drawPolygon(offscreenContext, x, color, isFilled, lineWidth, undefined, undefined, scale, undefined, undefined);
		}
		if(shape == "3pointRect"){	
		 	draw3PointRect(offscreenContext, x, color, isFilled, lineWidth, undefined, undefined, scale);	
		}
		if(shape == "paint-bucket"){
			if(wallCache.length == 0){
				const darknessBoundarys = getDarknessBoundarys();
				const tokenWalls = getVisionBlockingTokenWalls();
				allWalls = [...window.walls, ...darknessBoundarys, ...tokenWalls];
				wallCache = buildWallCache(allWalls);
			}
			bucketFill(offscreenContext, x/window.CURRENT_SCENE_DATA.scale_factor, y/window.CURRENT_SCENE_DATA.scale_factor, color, 1, false, undefined, undefined, undefined, undefined, allWalls, wallCache);
		}
					
	}

	ctx.drawImage(offscreenDraw, 0, 0); // draw to visible canvas only once so we render this once
	if($('#elev_legend_window').length>0 || openLegened == true){
		open_elev_legend()
	}
}
function open_elev_legend(){
	const mobileUI = $('body').hasClass('mobileAVTTUI');
	const position = {
		top: mobileUI ? '7px' :'32px',
		left: mobileUI ? '150px':'317px'
	}
	let elevationWindow = find_or_create_generic_draggable_window('elev_legend_window', 'Elevation Legend', false, false, undefined, '200px', 'fit-content', position.top, position.left, false, '.row-color');
	elevationWindow.find('.elevationLegendDiv').remove();


	let legend = $(`<div class='elevationLegendDiv'></div>`)
	let legendHeights = Object.entries(window.elevHeights)
								.sort(([,a],[,b]) => b-a)
							    .reduce((r, [k, v]) => ({ ...r, [k]: v }), {});
	for(let i in legendHeights){
		let row = $(`<div class='row'><div class='row-color' style='background: ${i};'></div><div>${window.elevHeights[i]}</div></div>`)
		row.off('click.legendRow').on('click.legendRow', `.row-color`, function(e){
			e.stopPropagation();
			$('input#elev_height').val(`${window.elevHeights[i]}`)
		});
		legend.append(row);
	}

	elevationWindow.append(legend);
}

function close_elev_legend(){
	close_and_cleanup_generic_draggable_window('elev_legend_window')
}

// Canvas privacy noise can shift individual color channels. Prefer an exact
// palette match, then a unique nearest color within two levels per channel.
function elevationAtPixel(data, i, heights) {
	if (data[i+3] < 100) return;
	const exact = heights[`rgba(${data[i]},${data[i+1]},${data[i+2]},1)`];
	if (exact != null && exact !== '') return exact;
	let best = Infinity, result;
	for (const [color, height] of Object.entries(heights)) {
		const rgb = color.match(/^rgba\((\d+),(\d+),(\d+),1\)$/);
		if (!rgb || height == null || height === '') continue;
		const dr = data[i]-rgb[1], dg = data[i+1]-rgb[2], db = data[i+2]-rgb[3];
		if (Math.max(Math.abs(dr), Math.abs(dg), Math.abs(db)) > 2) continue;
		const distance = dr*dr + dg*dg + db*db;
		if (distance < best) {
			best = distance;
			result = height;
		} else if (distance === best && height !== result) result = undefined;
	}
	return result;
}

function check_token_elev(tokenid, elevContext=undefined){
	if (!window.elevHeights) return;
	elevContext ??= $('#elev_overlay')[0].getContext('2d', {willReadFrequently: true});
	const options = window.TOKEN_OBJECTS[tokenid].options;
	const left = Math.floor((parseInt(options.left) + options.size/2) / window.CURRENT_SCENE_DATA.scale_factor);
	const top = Math.floor((parseInt(options.top) + options.size/2) / window.CURRENT_SCENE_DATA.scale_factor);
	const pixels = elevContext.getImageData(left-1, top-1, 2, 2).data;
	for (const i of [12, 0, 4, 8]) {
		const height = elevationAtPixel(pixels, i, window.elevHeights);
		if (height != null) {
			options.mapElev = height;
			return;
		}
	}
	options.mapElev = 0;
}

function redraw_drawn_light(darknessMoved = false){
	let lightCanvas = document.getElementById("light_overlay");
	if (!lightCanvas?.width || !lightCanvas?.height) {
		console.warn('Attempted light draw without scene being loaded or missing image');
		return;
	}
	let lightCtx = lightCanvas.getContext("2d");
	lightCtx.clearRect(0, 0, lightCanvas.width, lightCanvas.height);
	const drawings = window.DRAWINGS.filter(d => d[1] == "light")

	let offscreenDraw = new OffscreenCanvas(lightCanvas.width, lightCanvas.height);
	let offscreenContext = offscreenDraw.getContext('2d');

	let wallCache = [];
	let allWalls = [];

	for (let i = 0; i < drawings.length; i++) {
		let drawing_clone = $.extend(true, [], drawings[i]);
		let [shape, fill, color, x, y, width, height, lineWidth, scale, bucketRaidus, lineBlur] = drawing_clone;
		let isFilled = true;
		
	
		if(color == true){
			color = window.CURRENT_SCENE_DATA.daylight;
		}
		scale = (scale == undefined) ? window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion : scale/window.CURRENT_SCENE_DATA.conversion;
		let adjustedScale = scale/window.CURRENT_SCENE_DATA.scale_factor;

		if(shape == "eraser" || shape =="rect" || shape == "arc" || shape == "cone" || shape == "paint-bucket"){
			x = x / adjustedScale;
			y = y / adjustedScale;
			if(shape != "paint-bucket"){
				height = height / adjustedScale;
				width = width / adjustedScale;
			}
			else{
				width = (width != undefined) ? width/window.CURRENT_SCENE_DATA.fpsq*window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor : undefined
				height = (height != undefined) ? height/window.CURRENT_SCENE_DATA.fpsq*window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.scale_factor : undefined
			}
		}
		

		if (lineBlur != undefined && shape != "paint-bucket") {
			offscreenContext.save();
			offscreenContext.filter = `blur(${lineBlur}px)`;
		}

		if (shape == "eraser") {
			if (lineBlur != undefined) {
				offscreenContext.globalCompositeOperation = 'destination-out';
				drawRect(offscreenContext, x, y, width, height, '#000', true, 0);
			}
			else {
				offscreenContext.clearRect(x / window.CURRENT_SCENE_DATA.scale_factor, y / window.CURRENT_SCENE_DATA.scale_factor, width / window.CURRENT_SCENE_DATA.scale_factor, height / window.CURRENT_SCENE_DATA.scale_factor);
			}	
		}
		else if (shape == "rect") {
			drawRect(offscreenContext,x, y, width, height, color, isFilled, lineWidth);
		}
		else if (shape == "arc") {
			const radius = width
			drawCircle(offscreenContext,x, y, radius, color, isFilled, lineWidth);
		}
		else if (shape == "cone") {
			drawCone(offscreenContext, x, y, width, height, color, isFilled, lineWidth);
		}
		else if (shape == "line") {
			drawLine(offscreenContext,x, y, width, height, color, lineWidth, scale);		
		}
		else if (shape == "polygon") {
			drawPolygon(offscreenContext,x, color, isFilled, lineWidth, undefined, undefined, scale);
			// ctx.stroke();
		}
		else if (shape == "brush") {
			drawBrushstroke(offscreenContext, x, color, lineWidth, scale);
		}
		else if(shape == "paint-bucket"){
			if(wallCache.length == 0){					
				const darknessBoundarys = getDarknessBoundarys();
				const tokenWalls = getVisionBlockingTokenWalls();
				allWalls = [...window.walls, ...darknessBoundarys, ...tokenWalls];
				wallCache = buildWallCache(allWalls);
			}
			
			bucketFill(offscreenContext, x / window.CURRENT_SCENE_DATA.scale_factor, y / window.CURRENT_SCENE_DATA.scale_factor, color, 1, true, width, height, lineBlur, darknessMoved, allWalls, wallCache);
		}
		else if(shape == "3pointRect"){
		 	draw3PointRect(offscreenContext, x, color, isFilled, lineWidth, undefined, undefined, scale);	
		}
		if (lineBlur != undefined) {
			offscreenContext.restore();
		}
	}

	lightCtx.drawImage(offscreenDraw, 0, 0); // draw to visible canvas only once so we render this once
}

function setVisionLightOffscreenCanvas(){
	//To Do: look at zeroing these out when no bucket fills, vision are present in scene to save memory
	const {sceneWidth, sceneHeight} = getSceneMapSize()
	const isLinuxBlink = /Linux/.test(navigator.userAgent) && (Boolean(window.chrome) || /Chrome|Chromium/.test(navigator.userAgent));
	function create_or_set_offscreen_canvas(name, ctx = true, readFrequently = false){
		if(name==undefined)
			return;
		if(window[name] == undefined){
			window[name] = new OffscreenCanvas(sceneWidth, sceneHeight);
			if (ctx)
				window[`${name}Context`] = window[name].getContext('2d', { willReadFrequently: readFrequently });
		} else{
			window[name].width = sceneWidth;
			window[name].height = sceneHeight;
		}
	}

	create_or_set_offscreen_canvas('offScreenCombine'); // general purpose offscreen canvas used for repetative short term things like combining vision circles, line of sight, fog, applying blurs etc. Each usage is contained and clears or fills a rect the size of the canvas
	create_or_set_offscreen_canvas('lightInLos', true, isLinuxBlink); // used to store token and drawn light thats in line of sight, checked against to reveal/hide tokens
	create_or_set_offscreen_canvas('offscreenCanvasMask'); // used to combine line of sights and drawn to raycastingCanvas after
	create_or_set_offscreen_canvas('moveOffscreenCanvasMask', true, true); // used to store moveable area that's checked against while moving tokens
	create_or_set_offscreen_canvas('devilsightCanvas'); //devilsight canvas is used to combine with darkness aoe (or other magical darkness sources if implemented)
	create_or_set_offscreen_canvas('truesightCanvas', true, isLinuxBlink); //this is stored and checked against in vision checks for invisible creatures (also works like devilsight for magical darkness)
}
function open_portal_config(){

	const container = find_or_create_generic_draggable_window('portal_config_window', 'Portal Configuration', false, false, undefined, '560px', 'fit-content', '6px', '150px', false, `input, button`, false, true, ()=>{window.portalsInConfig = undefined;});	
	container.css('max-height', 'calc(100% - 25px)')
	container.find('.portal-listing').remove();
	if(window.portalsInConfig == undefined){
		window.portalsInConfig = {};
	}
	const portals = window.DRAWINGS.filter(d => {
		if(d[1] != "wall")
			return false;
		
		const type = Object.keys(doorColors).find(key => Object.keys(doorColors[key]).find(key2 => doorColors[key][key2] === d[2]));
		return type == 12 || type == 13;
	});
	const listing = $(`<div class='portal-listing'></div>`)
	const table = $(`<table class='portal-table'></table>`)
	const colGroup = $(`<colgroup>
						<col style="width: 40px"> 
						<col style="width: 200px;">  
						<col style="width: 50px;"> 
						<col style="width: 50px;"> 
						<col style="width: auto;"> 
						<col style="width: 40px;">
						<col style="width: 40px;"> 
					</colgroup>`)
	const tableHeaders = $(`<tr><th>Find Portal</th><th>Name</th><th>Always Show Name</th><th>Place Linked Portal</th><th>Linked To</th><th>Copy ID</th><th>More</th></tr>`)
	table.append(colGroup, tableHeaders);
	listing.append(table);
	const addPortal = $(`<button id='addPortal'>Add Portal</button>`)
	listing.append(addPortal);
	addPortal.off('pointerdown.addPortal').on('pointerdown.addPortal', function(){
	
		$('#select-button').click();
		$('#tokenOptionsClickCloseDiv').click();
		let target = $("#temp_overlay, #fog_overlay, #VTT, #black_layer, #capture_mouse");
		$("#capture_mouse").css('z-index', '50');
		let canvas = document.getElementById("temp_overlay");
		let context = canvas.getContext("2d");
		target.css('cursor', 'crosshair');
		target.off('mousemove.drawTele').on('mousemove.drawTele', function(e){
			clear_temp_canvas();
			let brushpoints = [];
			let [endX, endY] = get_event_cursor_position(e);
			let [rectX, rectY] = [endX - window.CURRENT_SCENE_DATA.hpps/2, endY-window.CURRENT_SCENE_DATA.vpps/2]
			context.setLineDash([5, 5])
			drawRect(context, rectX, rectY, window.CURRENT_SCENE_DATA.hpps, window.CURRENT_SCENE_DATA.vpps, '#fff', false)

			context.setLineDash([])
		});
		target.off('mouseup.setTele touchend.setTele').on('mouseup.setTele touchend.setTele', function(e){
			if ( e.button == 2) {
				return;
			}

			const [mouseX, mouseY] = get_event_cursor_position(e);
		
			let data = ['line',
						'wall',
						'rgba(25, 25, 180, 1)',
						mouseX-5,
						mouseY,
						mouseX+5,
						mouseY,
						12,
						window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						false, 
						'', 
						''
			]
			const wallExists = window.DRAWINGS.find(d => d[1] == 'wall' && d[3] == data[3] && d[4] == data[4] && d[5] == data[5] && d[6] == data[6]);
			if(!wallExists){
				window.DRAWINGS.push(data);
				pushWallUndo({
					undo: [[...data]],
				})
			}
			let newPortalId = `${mouseX-5}${mouseY}${mouseX+5}${mouseY}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','') 

			
			let options = {
				...default_options(),
				left: `${mouseX-25}px`,
				top: `${mouseY-25}px`,
				id: newPortalId,
				vision:{
					feet: 0,
					color: `rgba(0, 0, 0, 0)`
				},
				devilsight:{
					feet: 0,
					color: `rgba(0, 0, 0, 0)`
				},
				truesight:{
					feet: 0,
					color: `rgba(0, 0, 0, 0)`
				},
				imgsrc: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=`,
				type: 'door',
				size: 50,
				scaleCreated: window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				auraislight: false,
				alwaysshowname: window.TOKEN_SETTINGS.alwaysshowname != undefined ? window.TOKEN_SETTINGS.alwaysshowname : false
			};
			
			create_update_token(options);
			
			redraw_light_walls();
			sync_drawings();
			open_portal_config();
			clear_temp_canvas();
			target.off('mouseup.setTele touchend.setTele');
			target.off('mousemove.drawTele')
			$("#capture_mouse").css('z-index', '25');
		});
	})
	container.append(listing);
	if(portals.length>0){
		for(let i=0; i<portals.length; i++){
			const portal_clone = $.extend(true, [], portals[i]);
			const [shape, fill, color, x, y, width, height] = portal_clone;
			const portalId = `${x}${y}${width}${height}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','');

			if(window.TOKEN_OBJECTS[portalId] == undefined){
				let portalDoorButton = $(`[data-id='${portalId}'].door-button`)
				if(portalDoorButton.length == 0)
					continue;
				let options = {
					...default_options(),
					left: `${parseFloat(portalDoorButton.css('--mid-x')) - 25}px`,
					top: `${parseFloat(portalDoorButton.css('--mid-y')) - 25}px`,
					id: portalId,
					vision:{
						feet: 0,
						color: `rgba(0, 0, 0, 0)`
					},
					devilsight:{
						feet: 0,
						color: `rgba(0, 0, 0, 0)`
					},
					truesight:{
						feet: 0,
						color: `rgba(0, 0, 0, 0)`
					},
					imgsrc: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=`,
					type: 'door',
					size: 50,
					scaleCreated: window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
					auraislight: false,
					alwaysshowname: window.TOKEN_SETTINGS.alwaysshowname != undefined ? window.TOKEN_SETTINGS.alwaysshowname : false
				};
				create_update_token(options);
			}
			if(window.all_token_objects[portalId] == undefined){
				window.all_token_objects[portalId] = window.TOKEN_OBJECTS[portalId]	
			}
			const portalObject = {
				id: portalId,
				sceneId: window.CURRENT_SCENE_DATA.id,
				token: $.extend(true, {}, window.TOKEN_OBJECTS[portalId]),
				portalWall: portal_clone
			};
			window.portalsInConfig[portalId] = portalObject;
		}
	}
	if(Object.keys(window.portalsInConfig).length > 0){
		function addPortalCell(row, $element){
			const cell = $(`<td></td>`);
			cell.append($element);
			row.append(cell);
		}
		for(let portalId in window.portalsInConfig){
			const portal = window.portalsInConfig[portalId];
			const portalRow = $(`<tr class='portal-entry' data-id='${portalId}'></tr>`);
			const locatePortal = portal.sceneId == window.CURRENT_SCENE_DATA.id 
				? $(`<button class='locate-portal portalButton'>
					<svg class="findSVG" xmlns="http://www.w3.org/2000/svg" height="24px" viewBox="0 0 24 24" width="24px" fill="#000000"><path d="M0 0h24v24H0z" fill="none"/><path d="M12 11c1.33 0 4 .67 4 2v.16c-.97 1.12-2.4 1.84-4 1.84s-3.03-.72-4-1.84V13c0-1.33 2.67-2 4-2zm0-1c-1.1 0-2-.9-2-2s.9-2 2-2 2 .9 2 2-.9 2-2 2zm6 .2C18 6.57 15.35 4 12 4s-6 2.57-6 6.2c0 2.34 1.95 5.44 6 9.14 4.05-3.7 6-6.8 6-9.14zM12 2c4.2 0 8 3.22 8 8.2 0 3.32-2.67 7.25-8 11.8-5.33-4.55-8-8.48-8-11.8C4 5.22 7.8 2 12 2z"/></svg>
				</button>`)	
				: $(`<button class='go-to-scene-portal portalButton'>
					<span class="material-symbols-outlined">
						map_search
					</span>
				</button>`)	

			addPortalCell(portalRow, locatePortal);
			const portalOptions = portal.token?.options;
			const nameInput = $(`<input type='text' class='portal-name' placeholder='Portal Name' value='${portalOptions?.name ?? ''}' />`);
			addPortalCell(portalRow, nameInput);
			
			const checkboxShowName = $(`<input class="portal-show-name" type='checkbox' id="showName_${portalId}" ${portalOptions?.alwaysshowname ? 'checked' : ''}></input>`)
			addPortalCell(portalRow, checkboxShowName);
	
			const placeLinkedPortalButton = $(`<button class='place-linked-portal portalButton'><svg class="findSVG" width="24px" height="24px" viewBox="-2 -2 22 24" xmlns="http://www.w3.org/2000/svg" "=""><path fill-rule="evenodd" clip-rule="evenodd" d="M7.2 10.8V18h3.6v-7.2H18V7.2h-7.2V0H7.2v7.2H0v3.6h7.2z"></path></svg></button>`);
			addPortalCell(portalRow, placeLinkedPortalButton);
			
			let connectedText = '';
			const teleportCoords = portalOptions?.teleporterCoords;
			if(teleportCoords?.left != undefined){
				connectedText = `<span class='connected-portal'>x: ${teleportCoords.left}, y: ${teleportCoords.top}</span>`
			}else if(teleportCoords?.linkedPortalId != undefined){
				const linkedPortalId = teleportCoords.linkedPortalId;
				const linkedPortal = window.portalsInConfig[teleportCoords.linkedPortalId]?.token ?? window.all_token_objects[teleportCoords.linkedPortalId];
				const name = linkedPortal?.options?.name;
				const sceneId = teleportCoords.sceneId;
				const scene = window.ScenesHandler.scenes.find(d => d.id == sceneId);
				connectedText = `${name != undefined ? `<span class='connected-portal'>Portal: ${name}</span><br>` : ``}<span class='connected-portal'>Scene: ${scene.title}</span>`
			}
			

			const currentLinkedPortalButton = $(`<div class='connected-portal-container'>${connectedText}</div>`);
			addPortalCell(portalRow, currentLinkedPortalButton);

			const copyPortalButton = $('<button class="copy-portal-id portalButton" style="font-size:10px;"><span class="material-symbols-outlined">link</span></button>')		
			addPortalCell(portalRow, copyPortalButton);
			
			const portalSettingsButton = $(`<button class="portal-settings portalButton" style="font-size:10px;"><span class="material-symbols-outlined">more_vert</span></button>`);
			addPortalCell(portalRow, portalSettingsButton);

			table.append(portalRow);
		}
	}

	const locatePortal = function(el){
		const id = $(el).closest('.portal-entry').attr('data-id');
		window.TOKEN_OBJECTS[id]?.highlight()
	};
	const goToScene = function(el){
		const id = $(el).closest('.portal-entry').attr('data-id');
		const sceneId = window.portalsInConfig[id].sceneId;
		window.MB.sendMessage("custom/myVTT/switch_scene", { sceneId: sceneId, switch_dm: true });
		window.TELEPORTER_PASTE_BUFFER = {
			'targetToken': id,
			'tokens': {}
		}
		$("#scenes-panel .dm_scenes_button.selected-scene").removeClass("selected-scene");
		$(`#scenes-panel [data-scene-id="${sceneId}"] .dm_scenes_button`).addClass("selected-scene");				
	};


	const placeLinkedPortal = function(el){
		const portalId = $(el).closest('.portal-entry').attr('data-id');
		const portal = window.portalsInConfig[portalId];
	
		const wall = window.portalsInConfig[portalId].portalWall;
		
		let scale = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor/portal.token.options.scaleCreated : 1/portal.token.options.scaleCreated ;
		$('#select-button').click();
		$('#tokenOptionsClickCloseDiv').click();
		let target = $("#temp_overlay, #fog_overlay, #VTT, #black_layer");	
		$("#capture_mouse").css('z-index', '50');
		let canvas = document.getElementById("temp_overlay");
		let context = canvas.getContext("2d");
		target.css('cursor', 'crosshair');
		target.off('mousemove.drawTele').on('mousemove.drawTele', function(e){
			clear_temp_canvas();
			let brushpoints = [];
			let [endX, endY] = get_event_cursor_position(e);
			let [rectX, rectY] = [endX - window.CURRENT_SCENE_DATA.hpps/2, endY-window.CURRENT_SCENE_DATA.vpps/2]
			context.setLineDash([5, 5])
			drawRect(context, rectX, rectY, window.CURRENT_SCENE_DATA.hpps, window.CURRENT_SCENE_DATA.vpps, '#fff', false)
			if(window.TOKEN_OBJECTS[portalId] != undefined){
				let [originX, originY] = [(parseInt(window.TOKEN_OBJECTS[portalId].options.left)+25)*scale, (parseInt(window.TOKEN_OBJECTS[portalId].options.top)+25)*scale]
							
				endX = endX - (endX-originX)*0.03;
				endY = endY - (endY-originY)*0.03;
				brushpoints.push({x:originX, y:originY}); // 4 points so arrow head works
				brushpoints.push({x:originX, y:originY});
				brushpoints.push({x:originX, y:originY});
				brushpoints.push({x:originX, y:originY});
				// draw a dot
				brushpoints.push({x:endX, y:endY});
				

				drawBrushArrow(context, brushpoints,'#fff',6, undefined, 'dash');
			}

			context.setLineDash([])
		});
		target.off('mouseup.setTele touchend.setTele').on('mouseup.setTele touchend.setTele', function(e){
			if ( e.button == 2) {
				return;
			}

			const [mouseX, mouseY] = get_event_cursor_position(e);
			const [originX, originY] = [(parseInt(portal.token.options.left)+25)*scale, (parseInt(portal.token.options.top)+25)*scale]
			
			let data = ['line',
						'wall',
						wall[2],
						mouseX-5,
						mouseY,
						mouseX+5,
						mouseY,
						12,
						window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						wall[9],
						(wall[10] != undefined ? wall[10] : ""),
						(wall[11] != undefined ? wall[11] : "")
			]
			const wallExists = window.DRAWINGS.find(d => d[1] == 'wall' && d[3] == data[3] && d[4] == data[4] && d[5] == data[5] && d[6] == data[6]);
			if(!wallExists){
				window.DRAWINGS.push(data);
				pushWallUndo({
					undo: [[...data]],
				})
			}
			
			let clonePortalId = `${mouseX-5}${mouseY}${mouseX+5}${mouseY}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','') 
			let teleporterCoords;
			if(window.CURRENT_SCENE_DATA.id != portal.sceneId){
				teleporterCoords = {'linkedPortalId': portalId, 'sceneId': portal.sceneId}
				const oldPortalCoords = {'linkedPortalId': clonePortalId, 'sceneId': window.CURRENT_SCENE_DATA.id};
				portal.token.options.teleporterCoords = oldPortalCoords;
				portal.token.debounceSyncMessage($.extend(true, {}, portal.token.options), portal.sceneId);
				if(window.all_token_objects[portalId] != undefined){
					window.all_token_objects[portalId].options.teleporterCoords = oldPortalCoords
				}
			} else{
				teleporterCoords = {
					'left': originX,
					'top': originY,
					'scale': window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1
				}
				window.TOKEN_OBJECTS[portalId].options.teleporterCoords = {'left': mouseX, 'top': mouseY, 'scale': window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1}
				if(window.all_token_objects[portalId] != undefined){
					window.all_token_objects[portalId].options.teleporterCoords = {'left': mouseX, 'top': mouseY, 'scale': window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1}
				}
				window.TOKEN_OBJECTS[portalId].place(0);
				window.TOKEN_OBJECTS[portalId].sync();
			}
			
			let options = {
				...default_options(),
				left: `${mouseX-25}px`,
				top: `${mouseY-25}px`,
				id: clonePortalId,
				vision:{
					feet: 0,
					color: `rgba(0, 0, 0, 0)`
				},
				devilsight:{
					feet: 0,
					color: `rgba(0, 0, 0, 0)`
				},
				truesight:{
					feet: 0,
					color: `rgba(0, 0, 0, 0)`
				},
				imgsrc: `data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=`,
				type: 'door',
				size: 50,
				scaleCreated: window.CURRENT_SCENE_DATA.scale_factor,
				auraislight: false,
				alwaysshowname: window.TOKEN_SETTINGS.alwaysshowname != undefined ? window.TOKEN_SETTINGS.alwaysshowname : false,
				teleporterCoords
			};
			
			create_update_token(options);
			
			redraw_light_walls();
			sync_drawings();
			open_portal_config();
			clear_temp_canvas();
			target.off('mouseup.setTele touchend.setTele');
			target.off('mousemove.drawTele')
			$("#capture_mouse").css('z-index', '25');
		});

	};
	const changeName = function(el){
		const input = $(el);
		const newName = input.val();
		const portalId = input.closest('.portal-entry').attr('data-id');
		const portal = window.portalsInConfig[portalId];
		portal.token.options.name = newName;
		portal.token.debounceSyncMessage($.extend(true, {}, portal.token.options), portal.sceneId);
		if(window.all_token_objects[portalId] != undefined){
			window.all_token_objects[portalId].options.name = newName;
		}
		if(window.TOKEN_OBJECTS[portalId] != undefined){
			window.TOKEN_OBJECTS[portalId].options.name = newName;
			window.TOKEN_OBJECTS[portalId].place(0);
		}
		open_portal_config();
	}
	const changeShowName = function(el){

		const input = $(el);
		const checked = input.prop('checked');
		const portalId = input.closest('.portal-entry').attr('data-id');
		const portal = window.portalsInConfig[portalId];
		portal.token.options.alwaysshowname = checked;
		portal.token.debounceSyncMessage($.extend(true, {}, portal.token.options), portal.sceneId);
		if(window.all_token_objects[portalId] != undefined){
			window.all_token_objects[portalId].options.alwaysshowname = checked;
		}
		if(window.TOKEN_OBJECTS[portalId] != undefined){
			window.TOKEN_OBJECTS[portalId].options.alwaysshowname = checked;
			window.TOKEN_OBJECTS[portalId].place(0);
		}
	};

	const copyPortalId = function(el){
		const id = $(el).closest('.portal-entry').attr('data-id');	
		const sceneId = window.portalsInConfig[id].sceneId;
		navigator.clipboard.writeText(`${id};${sceneId}`);
		showTempMessage('Portal ID copied to clipboard');
	}
	const portalSettings = function(el, e){
		e.stopPropagation();
		const id = $(el).closest('.portal-entry').attr('data-id');
		const sceneId = window.portalsInConfig[id].sceneId;

		//have menu open to the right of click instead of left as it would for tokens
		if(e.touches != undefined){
			e.touches[0].clientX += 250;
		}else{
			e.clientX += 250;
		}

		if(sceneId != window.CURRENT_SCENE_DATA.id){
			token_context_menu_expanded([id], e, window.portalsInConfig[id])
			return;
		}
		token_context_menu_expanded([id], e)
		return;
	}

	

	listing.off('change.portalInputs focusout.portalInputs').on('change.portalInputs focusout.portalInputs', '.portal-name, .portal-show-name', function(){
		const classList = this.classList;
		if(classList.contains('portal-name')){
			changeName(this);
			return;
		} else if(classList.contains('portal-show-name')){
			changeShowName(this);
			return;
		}
	})

	listing.off('pointerdown.portalButtons').on('pointerdown.portalButtons', '.locate-portal, .go-to-scene-portal, .copy-portal-id, .place-linked-portal, .portal-settings', function(event){
		const classList = this.classList;
		if(classList.contains('locate-portal')){
			locatePortal(this);
			return;
		} else if(classList.contains('go-to-scene-portal')){
			goToScene(this);
			return;
		} else if(classList.contains('place-linked-portal')){
			placeLinkedPortal(this);
			return;
		} else if(classList.contains('copy-portal-id')){
			copyPortalId(this);
			return;
		} else if(classList.contains('portal-settings')){
			portalSettings(this, event);
			return;
		}
		
	})
	listing.off('pointerdown.closeTokenMenu').on('pointerdown.closeTokenMenu', function(event){
		setTimeout(close_token_context_menu,  50);
	})
	
	listing.off('mouseenter.locatePortal, focusin.locatePortal').on('mouseenter.locatePortal, focusin.locatePortal', '.portal-entry', function(){
		const row = $(this);
		const id = row.attr('data-id');
		$(`.door-button[data-id="${id}"]`).addClass('portalHighlight');
	})
	listing.off('mouseleave.locatePortal, focusout.locatePortal').on('mouseleave.locatePortal, focusout.locatePortal', '.portal-entry', function(){
		const row = $(this);
		const id = row.attr('data-id');
		if(row.find('input.portal-name:focus').length>0)
			return;
		$(`.door-button[data-id="${id}"]`).removeClass('portalHighlight');
	})

	listing.off('mouseover.overflowName').on('mouseover.overflowName', '.connected-portal', function(e){
        const target = $(e.currentTarget)
        
        const text = $(e.currentTarget).text();
        const text_calc = $('body>div.track-name:first');
        text_calc.html(`${text}.....`);
        const nameWidth = text_calc.width();
        const overflowVal = target.closest('td').width() + 10;

        target.css({
            "--name-width-overflow": (overflowVal - nameWidth < 0) ? overflowVal - 10 - nameWidth+'px' : 0,
            "--overflow-speed": (overflowVal - nameWidth < 0) ? parseInt(nameWidth)*10+'ms' : 800+'ms'
        });   
    })


	
}
/*
Clears and redraws all walls from window.DRAWINGS, also redraws wall heights if present.
Rebuilds window.walls with Boundary objects for all walls.
Places or adjusts door buttons with their current state.
This stores line of sight data for 'point LoS' drawing tools, in draw, elev, light, fog menus.

Options
	clear: if true clears the canvas that shows the walls to the DM.
			Used to force clearing this canvas when displayWalls is not expected to be true.
			Most of the time we will want to clear this as we are immediately redrawing to that canvas. 
			It also means less data stored in memory when not displaying walls as a cleared canvas is less memory then one with drawings on it
	editingWallPoints: if true we have edit points selected, do reduced checks while we move/scale walls to prevent lag while editing.
	wallsChanged: if true, force clearing the window.lightDrawingLosCache which stores line of sight data for 'point LoS' drawing tools, in draw, elev, light, fog menus. 
					this is cleared on scene load already so this is only used when editing walls.
*/
function redraw_light_walls(options = {clearCanvas: true, editingWallPoints: false, wallsChanged: false}){
	const {clearCanvas, editingWallPoints, wallsChanged} = {clearCanvas: true, editingWallPoints: false, wallsChanged: false, ...options};
	if (wallsChanged){
		window.lightDrawingLosCache = {};
		window.lightAuraClipPolygon = {};
		window.lineOfSightPolygons = {};
	} 
	let showWallsToggle = $('#show_walls').hasClass('button-enabled');
	let canvas = document.getElementById("walls_layer");	

	$(`[id*='wallHeight']`).remove();
	let ctx = canvas.getContext("2d");
	ctx.setLineDash([]);
	let displayWalls = showWallsToggle == true || $('#wall_button').hasClass('button-enabled') || $('.top_menu.visible [data-shape="paint-bucket"]').hasClass('button-enabled')
	if(displayWalls){
		$('#walls_layer').css('display', '');
	}
	else{
		$('#walls_layer').css('display', 'none');
	}
	const { sceneWidth, sceneHeight } = getSceneMapSize();

	if(displayWalls == true || clearCanvas)
		ctx.clearRect(0, 0, canvas.width, canvas.height);



	window.walls =[];


	let wall5 = new Boundary(new Vector(0, 0), new Vector(sceneWidth, 0), 0);
	window.walls.push(wall5);
	let wall6 = new Boundary(new Vector(0, 0), new Vector(0, sceneHeight), 0);
	window.walls.push(wall6);
	let wall7 = new Boundary(new Vector(sceneWidth, 0), new Vector(sceneWidth, sceneHeight), 0);
	window.walls.push(wall7);
	let wall8 = new Boundary(new Vector(0, sceneHeight), new Vector(sceneWidth, sceneHeight), 0);
	window.walls.push(wall8);

	const drawings = window.DRAWINGS.filter(d => d[1] == "wall");


	let currentDoors = $('.door-button');
	currentDoors.attr('removeAfterDraw', 'true');
	

	if(drawings.length > 0){
		$('#VTT').css('--walls-up-shadow-percent', '30%');
	}
	else{
		$('#VTT').css('--walls-up-shadow-percent', '0%');
	}
	const offscreenCanvas = new OffscreenCanvas(canvas.width, canvas.height);

	const offscreenContext = offscreenCanvas.getContext('2d');
	for (let i = 0; i < drawings.length; i++) {
		let drawing_clone = $.extend(true, [], drawings[i]);
		let [shape, fill, color, x, y, width, height, lineWidth, scale, hidden, wallBottom, wallTop] = drawing_clone;

		if(lineWidth == undefined || lineWidth == null){
			lineWidth = 6;
		}
		wallBottom = wallBottom == null ? "" : wallBottom;
		wallTop = wallTop == null ? "" : wallTop;

		let currentSceneScale = window.CURRENT_SCENE_DATA.scale_factor ? parseFloat(window.CURRENT_SCENE_DATA.scale_factor) : 1;
		let currentSceneConversion = window.CURRENT_SCENE_DATA.conversion ? parseFloat(window.CURRENT_SCENE_DATA.conversion) : 1;

		scale = (scale == undefined) ?  currentSceneScale/currentSceneConversion : scale/currentSceneConversion;
		let adjustedScale = scale/currentSceneScale;
		lineWidth = Math.min(lineWidth, Math.max(lineWidth/window.ZOOM/currentSceneScale, 1));
		if (displayWalls) {
				
			if(!editingWallPoints && ((wallBottom != undefined && wallBottom != '') || (wallTop != undefined && wallTop != ''))){
				draw_text(
				    ctx,
				    undefined,
					((x+width)/2-(10 * parseFloat(window.CURRENT_SCENE_DATA.scale_factor))) / adjustedScale,
					((y+height)/2) / adjustedScale,
				    30 * parseFloat(window.CURRENT_SCENE_DATA.scale_factor),
				    30 * parseFloat(window.CURRENT_SCENE_DATA.scale_factor),
				    `${wallBottom && wallBottom != '' ? `B: ${wallBottom}` : ``} \n ${wallTop && wallTop != '' ? `T: ${wallTop}`: ``}`,
				    {
					    "font": "Arial",
					    "size": 10 * window.CURRENT_SCENE_DATA.scale_factor,
					    "weight": "400",
					    "style": "normal",
					    "underline": false,
					    "align": "left",
					    "color": "rgb(255, 255, 255)",
					    "shadow": "none"
					},
				    {size: 2, color: 'rgb(0, 0, 0)'},
				    undefined,
				    `wallHeight${parseInt(x)}${parseInt(y)}`,
				    undefined,
				    undefined,
				    true
				);
				drawLine(offscreenContext, x, y, width, height, color, lineWidth, scale, true);
			}
			else{
				drawLine(offscreenContext, x, y, width, height, color, lineWidth, scale);
			}
			
		}
		if(!editingWallPoints){
			let type = Object.keys(doorColors).find(key => Object.keys(doorColors[key]).find(key2 => doorColors[key][key2] === color))
			let open;
			let doorButton = $(`.door-button[data-x1='${x}'][data-y1='${y}'][data-x2='${width}'][data-y2='${height}'][data-scale='${scale}']`);
			let hiddenDoor = hidden ? ` hiddenDoor` : ``;
			let dataHidden = hidden;
			let notVisible = doorButton?.hasClass('notVisible') ? true : doorButton.length > 0 ? false : undefined;

			let doorType = (type == 1 || type == 3 || type == 6 || type == 7) ? `window` : (type == 8 || type == 9 || type == 10 || type == 11) ? `curtain` : (type == 12 || type == 13) ? `teleporter` : `door`;

			if(doorButton.find('.window').length > 0 && doorType != 'window' || doorButton.find('.window').length == 0 && doorType == 'window'){
				doorButton.remove();
			}


			if(doorButton.length==0 && doorColorsArray.includes(color)){
				
				let midX = Math.floor((x+width)/2) / scale * currentSceneScale;
				let midY = Math.floor((y+height)/2) / scale * currentSceneScale;


				let doorType = (type == 1 || type == 3 || type == 6 || type == 7) ? `window` : (type == 8 || type == 9 || type == 10 || type == 11) ? `curtain` : (type == 12 || type == 13) ? `teleporter` : `door`;
				
				let locked = (type == 2 || type == 3 || type == 5 || type == 7 || type == 9 || type == 11) ? ` locked` : ``;
				let secret = (type == 4 || type == 5 || type == 6 || type == 7 || type == 10 || type == 11 || type == 13) ? ` secret` : ``;
			
				open = (/rgba.*0\.5\)/g).test(color) ? ` open` : ` closed`;
				
				let openCloseDoorButton = $(`<div class='door-button ${locked}${secret}${open}${hiddenDoor}' ${dataHidden ? `data-hidden=true`: ''} data-x1='${x}' data-y1='${y}' data-x2='${width}' data-y2='${height}' data-scale='${scale}' style='--mid-x: ${midX}px; --mid-y: ${midY}px;'>
													<div class='${doorType} background'><div></div></div>
													<div class='${doorType} foreground'><div></div></div>
													<div class='door-icon'></div>
											</div>`)
				openCloseDoorButton.off('click.doors').on('click.doors', function(){

						if(doorType == `teleporter`){
							if(window.TELEPORTER_PASTE_BUFFER != undefined)
								return;

							let alreadyHighlighted = false;
							let tokenObject = window.TOKEN_OBJECTS[`${x}${y}${width}${height}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','')]

								
							if(tokenObject?.options?.teleporterCoords?.linkedPortalId != undefined && tokenObject.options.teleporterCoords.sceneId != window.CURRENT_SCENE_DATA.id){
								copy_selected_tokens(tokenObject.options.teleporterCoords.linkedPortalId);
								
								forSelTokens((token,id) => {
									token.selected = true;
									token.options.deleteableByPlayers = true;
								});
								delete_selected_tokens(false);
								
								window.MB.sendMessage('custom/myVTT/highlight', {
									id: tokenObject.options.id
								});
								
								async function teleportScene(tokenObject){

									let currentScene = await AboveApi.getCurrentScene(true);
									
									let playersOnCurrentScene = [];
									
									if(currentScene.playerscene && currentScene.playerscene.players){
										const playersNotOnScene =[];
										for(let i in currentScene.playerscene){
											if(currentScene.playerscene[i] != window.CURRENT_SCENE_DATA.id){
												playersNotOnScene.push(i);
											}
											else if(currentScene.playerscene[i] == window.CURRENT_SCENE_DATA.id){
												for(let pc of window.pcs){
													if(i == 'players' && playersNotOnScene.includes(pc.characterId))
														continue;
													playersOnCurrentScene.push({id: pc.characterId, user: pc.userId});
												}
											}
											
										}
										
									}
									else if(typeof currentScene.playerscene == 'string' && currentScene.playerscene == window.CURRENT_SCENE_DATA.id){
										for(let pc of window.pcs){
											playersOnCurrentScene.push({id: pc.characterId, user: pc.userId});
										}
									}
									playersOnCurrentScene = [...new Set(playersOnCurrentScene)];
									let movedPlayerIds = [];
									if(shiftHeld && window.TELEPORTER_PASTE_BUFFER.tokens){
										for(let token of Object.values(window.TELEPORTER_PASTE_BUFFER.tokens)){
											for(let player of playersOnCurrentScene){
												if(token.options.sheet != undefined){
													const splitId = token.options.id.split('/');
													const playerId = splitId[splitId.length - 1].split('?')[0];
													if(playerId == player.id)
														movedPlayerIds.push(player.id)
												}
												if(token.options.shared_vision == true || token.options.shared_vision == player.user){
													movedPlayerIds.push(player.id)
												}
											}
										};
									}
									if(!window.DM){
										movedPlayerIds.push(window.PLAYER_ID);
									}
									movedPlayerIds = [...new Set(movedPlayerIds)]
									
									if(currentScene.playerscene && currentScene.playerscene.players){
										sceneIds = {
											...currentScene.playerscene,         
										};
										for(let playerID of movedPlayerIds){
											sceneIds[playerID] = tokenObject.options.teleporterCoords.sceneId;
										}
										
									}
									else if(typeof currentScene.playerscene == 'string'){
										sceneIds = {
											players: currentScene.playerscene,
										};
										for(let playerID of movedPlayerIds){
											sceneIds[playerID] = tokenObject.options.teleporterCoords.sceneId;
										}
									}
									window.splitPlayerScenes = sceneIds;
									window.MB.sendMessage("custom/myVTT/switch_scene", { sceneId: sceneIds});
									if(window.DM){
										window.MB.sendMessage("custom/myVTT/switch_scene", { sceneId: tokenObject.options.teleporterCoords.sceneId, switch_dm: true });
										$("#scenes-panel .dm_scenes_button.selected-scene").removeClass("selected-scene");
										$(`#scenes-panel [data-scene-id="${tokenObject.options.teleporterCoords.sceneId}"] .dm_scenes_button`).addClass("selected-scene");
									} else{
										window.MB.sendMessage("custom/myVTT/update_dm_player_scenes", {splitPlayerScenes: window.splitPlayerScenes});
									}
								}
								teleportScene(tokenObject);
							}
							else if(tokenObject?.options?.teleporterCoords != undefined){
								let coords = tokenObject.options.teleporterCoords;
								if(tokenObject.options.teleporterCoords.sceneId == window.CURRENT_SCENE_DATA.id){
									const teleporterTokenId = tokenObject.options.teleporterCoords.linkedPortalId
									const targetPortal = window.TOKEN_OBJECTS[teleporterTokenId];
									const top = (parseInt(targetPortal.options.top) + 25);
									const left = (parseInt(targetPortal.options.left) + 25);
									const scale = targetPortal.options.scaleCreated ?? 1;
									coords = {left, top, scale};
								}
								forSelTokens((curr) => {
									if(!window.DM && (curr.options.restrictPlayerMove || curr.options.locked) && !curr.isCurrentPlayer() && curr.options.groupId == undefined) return
										
									const scaleCoversion = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor / coords.scale : 1 / coords.scale;
									curr.options.left = `${coords.left*scaleCoversion - curr.options.size/2}px`;
									curr.options.top = `${coords.top*scaleCoversion - curr.options.size/2}px`
								

									curr.place(0);
									if(shiftHeld){
										curr.options.speedAnim = true;
									}
									
									if(!alreadyHighlighted){
										if(shiftHeld){					
											curr.options.highlightCenter = true;
										}
										alreadyHighlighted = true;
										curr.highlight();
									}
									
									curr.sync();
									delete curr.options.speedAnim;
									delete curr.options.highlightCenter 
								})
							}
							return;
						}

						let locked = $(this).hasClass('locked');
						let secret = $(this).hasClass('secret');
						let type = $(this).children('.door').length > 0 ? (secret && locked  ?  5 : (locked ? 2 : (secret ? 4 : 0 ))) : $(this).children('.window').length > 0 ? (secret && locked  ?  7 : (locked ? 3 : (secret ? 6 : 1 ))) : $(this).children('.curtain').length > 0 ? (secret && locked  ?  11 : (locked ? 9 : (secret ? 10 : 8 ))) : secret ? 13 : 12
						if(!$(this).hasClass('locked') && (!shiftHeld || !window.DM)){
							open_close_door(x, y, width, height, type)
						}
						else if(shiftHeld && window.DM){
							const type = doorType == `door` ? (secret ? (!locked ? 5 : 4) : (!locked ? 2 : 0)) : doorType == `window` ? (secret ? (!locked ? 7 : 6) : (!locked ? 3 : 1)) : doorType == `curtain` ? (secret ? (!locked ? 11 : 10) : (!locked ? 9 : 8)) : secret ? 13 : 12
							const isOpen = $(this).hasClass('open') ? `open` : `closed`;
							openCloseDoorButton.toggleClass('locked', !locked);
							let doors = window.DRAWINGS.filter(d => (d[1] == "wall" && doorColorsArray.includes(d[2]) && d[3] == x && d[4] == y && d[5] == width && d[6] == height))  
						
							window.DRAWINGS = window.DRAWINGS.filter(d => d != doors[0]);
							

							let data = ['line',
										'wall',
										doorColors[type][isOpen],
										x,
										y,
										width,
										height,
										12,
										doors[0][8],
										doors[0][9],
										(doors[0][10] != undefined ? doors[0][10] : ""),
										(doors[0][11] != undefined ? doors[0][11] : "")
							];	
							window.DRAWINGS.push(data);
							pushWallUndo({
								undo: [[...data]],
								redo: [[...doors[0]]]
							})
							redraw_light_walls();
							redraw_drawn_light();
							redraw_light();


							sync_drawings();
						}
					});
				openCloseDoorButton.off('mouseleave.doors').on('mouseleave.doors', function(){
					$(this).toggleClass('ignore-hover', false);
				});

				
				$('#tokens').append(openCloseDoorButton);
				doorButton = openCloseDoorButton;
				
			}
			else if (doorColorsArray.includes(color)){		
				let secret = (type == 4 || type == 5 || type == 6 || type == 7 || type == 10 || type == 11 || type == 13) ? ` secret` : ``;

		
				let locked = (type == 2 || type == 3 || type == 5 || type == 7 || type == 9 || type == 11) ? ` locked` : ``;
				open = (/rgba.*0\.5\)/g).test(color) ? ` open` : ` closed`;
				if(doorButton.attr('class') != `door-button ${locked}${secret}${open}${hiddenDoor}`){
					doorButton.attr('class', `door-button ${locked}${secret}${open}${hiddenDoor}`)
					doorButton.toggleClass('ignore-hover', true);
				}
				
				doorButton.find('.condition-container').remove();		
			}
			if(doorButton.length ==1){
				let id = `${x}${y}${width}${height}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','') 
				doorButton.attr('data-id', `${x}${y}${width}${height}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.',''))
				if(notVisible != undefined)
					doorButton.toggleClass('notVisible', notVisible)
				doorButton.removeAttr('removeAfterDraw');

				door_note_icon(id);
				if(window.TOKEN_OBJECTS[id]?.options?.teleporterCoords != undefined || window.TOKEN_OBJECTS[id]?.options?.teleporterCoords?.linkedPortalId !== undefined){
					doorButton.toggleClass('linked', true);
				}
				if(window.TOKEN_OBJECTS[id] != undefined){
					setTokenLight(doorButton, window.TOKEN_OBJECTS[id].options);
				}
				
			}
			if((/rgba.*0\.5\)/g).test(color))
				continue;
			let drawnWall = new Boundary(new Vector(x/adjustedScale/window.CURRENT_SCENE_DATA.scale_factor, y/adjustedScale/window.CURRENT_SCENE_DATA.scale_factor), new Vector(width/adjustedScale/window.CURRENT_SCENE_DATA.scale_factor, height/adjustedScale/window.CURRENT_SCENE_DATA.scale_factor), type)
			drawnWall.scaleAdjustment = adjustedScale;
			drawnWall.wallBottom = wallBottom;
			drawnWall.wallTop = wallTop;
			drawnWall.terrainWall = color === 'rgba(0, 180, 80, 1)'
			window.walls.push(drawnWall);
		}
	}

	
	if(window.DM && $('#wall_button').hasClass('button-enabled') && $('#edit_wall').hasClass('button-enabled')){
		const selectedWallCanvas = new OffscreenCanvas(canvas.width, canvas.height); 
		window.selectedWallCtx = selectedWallCanvas.getContext('2d')
		window.selectedWallCtx.clearRect(0, 0, canvas.width, canvas.height);
		const currentSceneScale = window.CURRENT_SCENE_DATA.scale_factor ? parseFloat(window.CURRENT_SCENE_DATA.scale_factor)*window.CURRENT_SCENE_DATA.conversion : 1
		const circleSize = 15*window.CURRENT_SCENE_DATA.scale_factor;
		const centerDotSize = 4*window.CURRENT_SCENE_DATA.scale_factor;
		if(window.wallsBeingDragged?.length > 0){
			for(let i=0; i<window.wallsBeingDragged.length; i++){
				const drawIndex = window.wallsBeingDragged[i].drawingIndex;
				const pt1 = window.wallsBeingDragged[i].pt1;
				const pt2 = window.wallsBeingDragged[i].pt2;
				const scale = window.DRAWINGS[drawIndex][8];
				if(pt1 !== undefined){
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][3]/scale*currentSceneScale, window.DRAWINGS[drawIndex][4]/scale*currentSceneScale, centerDotSize, '#FFF', true, 0)
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][3]/scale*currentSceneScale, window.DRAWINGS[drawIndex][4]/scale*currentSceneScale, centerDotSize, '#000000', false, 1)
					
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][3]/scale*currentSceneScale, window.DRAWINGS[drawIndex][4]/scale*currentSceneScale, circleSize, '#000000', false, 1)	
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][3]/scale*currentSceneScale, window.DRAWINGS[drawIndex][4]/scale*currentSceneScale, circleSize, '#FFFFFF33', true, 0)
						
					drawCircle(window.selectedWallCtx, window.DRAWINGS[drawIndex][3]/scale*currentSceneScale, window.DRAWINGS[drawIndex][4]/scale*currentSceneScale, circleSize, '#FFFFFF33', true, 0)	
				}
				if(pt2 !== undefined){
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][5]/scale*currentSceneScale, window.DRAWINGS[drawIndex][6]/scale*currentSceneScale, centerDotSize, '#FFF', true, 0)
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][5]/scale*currentSceneScale, window.DRAWINGS[drawIndex][6]/scale*currentSceneScale, centerDotSize, '#000000', false, 1)
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][5]/scale*currentSceneScale, window.DRAWINGS[drawIndex][6]/scale*currentSceneScale, circleSize, '#000000', false, 1)
					drawCircle(offscreenContext, window.DRAWINGS[drawIndex][5]/scale*currentSceneScale, window.DRAWINGS[drawIndex][6]/scale*currentSceneScale, circleSize, '#FFFFFF33', true, 0)
					
					drawCircle(window.selectedWallCtx, window.DRAWINGS[drawIndex][5]/scale*currentSceneScale, window.DRAWINGS[drawIndex][6]/scale*currentSceneScale, circleSize, '#FFFFFF33', true, 0)
				}
			}
		}
		else if(window.selectedWalls != undefined){
			for(let i=0; i<window.selectedWalls.length; i++){
				
				const pt1 = window.selectedWalls[i].pt1;
				const pt2 = window.selectedWalls[i].pt2;
				const scale = window.selectedWalls[i].wall[8];
				if(pt1 !== undefined){			
					drawCircle(offscreenContext, pt1.x, pt1.y, centerDotSize, '#FFFFFF', true, 0)
					drawCircle(offscreenContext, pt1.x, pt1.y, centerDotSize, '#000000', false, 1)		
					drawCircle(offscreenContext, pt1.x, pt1.y, circleSize,  '#000000', false, 1)		
					drawCircle(offscreenContext, pt1.x, pt1.y, circleSize, '#FFFFFF33', true, 0)

					drawCircle(window.selectedWallCtx, pt1.x, pt1.y, circleSize, '#FFFFFF33', true, 0)
				}
				if(pt2 !== undefined){
					drawCircle(offscreenContext, pt2.x, pt2.y, centerDotSize, '#FFFFFF', true, 0)
					drawCircle(offscreenContext, pt2.x, pt2.y, centerDotSize, '#000000', false, 1)
					drawCircle(offscreenContext, pt2.x, pt2.y, circleSize,  '#000000', false, 1)
					drawCircle(offscreenContext, pt2.x, pt2.y, circleSize, '#FFFFFF33', true, 0)

					drawCircle(window.selectedWallCtx, pt2.x, pt2.y, circleSize, '#FFFFFF33', true, 0)
				}
			}
		}
	}
	else if(window.DM){
		delete window.selectedWallCanvas;
		delete window.selectedWallCtx;
	}
	if(displayWalls)
		ctx.drawImage(offscreenCanvas, 0, 0); 
	if(!editingWallPoints){
		check_darkness_value();
		if(window.DM){
			let regTest = new RegExp(window.CURRENT_SCENE_DATA.id,"g");
			let sceneDoorJournal = Object.keys(window.JOURNAL.notes).filter(d => regTest.test(d));

			for(journal in sceneDoorJournal){
				if($(`[data-id='${sceneDoorJournal[journal]}']`).length == 0){
					delete window.JOURNAL.notes[sceneDoorJournal[journal]]
					window.JOURNAL.persist();
				}

			}
		}
		$('.door-button[removeAfterDraw]').remove();
		if(displayWalls){
			$('.hiddenDoor').css('display', 'block');
		}
		else{
			$('.hiddenDoor').css('display', '');
		}
	}
}

function getVisionBlockingTokenWalls(){
	let visionTokens = Object.values(window.TOKEN_OBJECTS).filter(d => d.options.tokenWall);
	let visionBlockingTokenWalls = [];
	let playerTokenId = $(`.token[data-id*='${window.PLAYER_ID}']`).attr("data-id");
	if (window.visionBlockingTokenCache == undefined)
		window.visionBlockingTokenCache ={};
	for (let currentToken of visionTokens) {
		const tokenId = currentToken.options.id;
		const sharedVision = window.DM || 
			tokenId.includes(window.PLAYER_ID) ||
			window.TOKEN_OBJECTS[tokenId].options.share_vision == true ||
			window.TOKEN_OBJECTS[tokenId].options.share_vision == window.myUser ||
			(window.TOKEN_OBJECTS[tokenId].options.share_vision && is_spectator_page()) ||
			(playerTokenId == undefined && window.TOKEN_OBJECTS[tokenId].options.itemType == 'pc') 
		
		
	

		const tokenScale = currentToken.options.imageSize ? parseFloat(currentToken.options.imageSize) : 1;
		const sceneScale = window.CURRENT_SCENE_DATA.scale_factor ? window.CURRENT_SCENE_DATA.scale_factor : 1
		const adjustScale = (tokenScale - 1) / tokenScale / 2;
		const width = parseFloat(currentToken.sizeWidth()) * tokenScale / sceneScale;
		const height = parseFloat(currentToken.sizeHeight()) * tokenScale / sceneScale;
		const left = parseFloat(currentToken.options.left) / sceneScale - width * adjustScale;
		const top = parseFloat(currentToken.options.top) / sceneScale - height * adjustScale;
		const cX = (left + width / 2);
		const cY = (top + height / 2);
		const rot = currentToken.options.rotation ? parseFloat(currentToken.options.rotation) * (Math.PI / 180) : 0;
		const cachedData = window.visionBlockingTokenCache[currentToken.options.id];

		if (cachedData != undefined &&
			cachedData.left == left &&
			cachedData.top == top &&
			cachedData.width == width &&
			cachedData.height == height &&
			cachedData.sceneScale == sceneScale &&
			cachedData.tokenScale == tokenScale &&
			cachedData.rot == rot &&
			cachedData.boundaries != undefined &&
			cachedData.tokenWallPoly == JSON.stringify(currentToken.options.tokenWallPoly)
		){
			visionBlockingTokenWalls = [...visionBlockingTokenWalls, ...cachedData.boundaries];
			continue;
		}
		window.visionBlockingTokenCache[currentToken.options.id] = {
			left,
			top,
			width,
			height,
			sceneScale,
			tokenScale,
			rot,
			boundaries: [],
			tokenWallPoly: JSON.stringify(currentToken.options.tokenWallPoly)
		}
		if (currentToken.options.tokenWall && currentToken.options.tokenWall?.includes('circle')){
			let radius = (width / 2);
			let boundary = new Boundary({ x: cX, y: cY });
			boundary.radius = radius;
			boundary.tokenId = currentToken.options.id;
			if (currentToken.options.tokenWall.includes('Window')) {
				boundary.c = 1;
			} else if (currentToken.options.tokenWall.includes('Curtain')) {
				boundary.c = 8;
			}
			else if (currentToken.options.tokenWall.includes('Object')) {
				boundary.terrainWall = true;
				const boundary2 = { ...boundary }
				boundary2.getOtherPoint = true;
				visionBlockingTokenWalls.push(boundary2);
				window.visionBlockingTokenCache[currentToken.options.id].boundaries.push(boundary2);
			}
			visionBlockingTokenWalls.push(boundary);
			window.visionBlockingTokenCache[currentToken.options.id].boundaries.push(boundary);
		}
		else if (currentToken.options.tokenWall && currentToken.options.tokenWall?.includes('square')){
			const poly = rotatePoints([
				{ x: cX - width / 2, y: cY - height / 2 },
				{ x: cX - width / 2, y: cY + height / 2 },
				{ x: cX + width / 2, y: cY + height / 2 },
				{ x: cX + width / 2, y: cY - height / 2 }
			], cX, cY, rot);
			window.visionBlockingTokenCache[currentToken.options.id].boundaries = [];
			for (let i in poly) {
				let boundary = new Boundary()
				boundary.tokenId = currentToken.options.id;
				if (i == poly.length - 1) {
					boundary.a = poly[i];
					boundary.b = poly[0];
				}
				else {
					boundary.a = poly[i];
					boundary.b = poly[parseInt(i) + 1];
				}
				if(currentToken.options.tokenWall.includes('Window')){
					boundary.c = 1;
				}else if(currentToken.options.tokenWall.includes('Curtain')){
					boundary.c = 8;
				}
				else if(currentToken.options.tokenWall.includes('Object')){
					boundary.terrainWall = true;
				}

				visionBlockingTokenWalls.push(boundary);
				window.visionBlockingTokenCache[currentToken.options.id].boundaries.push(boundary);
			}
		}
		else if (currentToken.options.tokenWall && currentToken.options.tokenWall?.includes('poly')) {
			const wallPolygons = currentToken.options.tokenWallPoly == undefined
				? []
				: Array.isArray(currentToken.options.tokenWallPoly)
					? currentToken.options.tokenWallPoly
					: [currentToken.options.tokenWallPoly];
			if(wallPolygons.length == 0)
				continue;
			const tokenLeft = parseFloat(currentToken.options.left) / sceneScale;
			const tokenTop = parseFloat(currentToken.options.top) / sceneScale;
			for (const wallPolygon of wallPolygons) {
				if (wallPolygon.relativePoints?.length < 2)
					continue;
				const points = wallPolygon.relativePoints;
				const imageScale = wallPolygon.origImageSize != undefined && currentToken.options.imageSize != undefined ? currentToken.options.imageSize / wallPolygon.origImageSize : 1;
				const tokenSizeScale = wallPolygon.origSize != undefined ? currentToken.options.size / wallPolygon.origSize : 1;
				const rotatedPoints = points.map(pt => {

					let x = (pt.x * tokenSizeScale) / sceneScale;
					let y = (pt.y * tokenSizeScale) / sceneScale;

					x = cX + (tokenLeft + x - cX) * imageScale;
					y = cY + (tokenTop + y - cY) * imageScale;
					let rotatedPoint = rotatePoint(x, y, cX, cY, rot);
					const origRot = wallPolygon.origRot;
					if (origRot != undefined){
						rotatedPoint = rotatePoint(rotatedPoint.x, rotatedPoint.y, cX, cY, -1 * (parseFloat(origRot) * (Math.PI / 180)));
					}
					return { x: rotatedPoint.x, y: rotatedPoint.y };
				});
				const segmentCount = wallPolygon.isLine ? rotatedPoints.length - 1 : rotatedPoints.length;
				for (let i = 0; i < segmentCount; i++) {
					let boundary = new Boundary()
					boundary.tokenId = currentToken.options.id;
					boundary.a = rotatedPoints[i];
					boundary.b = rotatedPoints[(i + 1) % rotatedPoints.length];
					if (currentToken.options.tokenWall.includes('Window')) {
						boundary.c = 1;
					} else if (currentToken.options.tokenWall.includes('Curtain')) {
						boundary.c = 8;
					}
					else if (currentToken.options.tokenWall.includes('Object')) {
						boundary.terrainWall = true;
					}
					visionBlockingTokenWalls.push(boundary);
					window.visionBlockingTokenCache[currentToken.options.id].boundaries.push(boundary);
				}
			}
		}

	}
	return visionBlockingTokenWalls;
}

function getTokenWallColor(tokenWall) {
	if (tokenWall?.includes('Window'))
		return doorColors[1].closed;
	if (tokenWall?.includes('Curtain'))
		return doorColors[8].closed;
	if (tokenWall?.includes('Object'))
		return 'rgba(0, 180, 80, 1)';
	return 'rgba(0, 255, 0, 1)';
}

function clearTokenWallPreview() {
	const canvas = document.getElementById('token_wall_preview');
	canvas?.remove();
}

function drawTokenWallPreview(tokenId = window.drawingTokenWallTokenId) {
	const token = window.TOKEN_OBJECTS[tokenId];
	const wallSections = token?.options.tokenWallPoly;
	if (!token || token.options.tokenStyleSelect === 'roof' || (window.drawingTokenPolygonOption ?? 'tokenWallPoly') !== 'tokenWallPoly' || !wallSections || (Array.isArray(wallSections) && wallSections.length === 0)) {
		clearTokenWallPreview();
		return;
	}
	let canvas = document.getElementById('token_wall_preview');
	if (!canvas) {
		const parent = document.getElementById('scene_map_container');
		const tempCanvas = document.getElementById('temp_overlay');
		if (!parent || !tempCanvas) {
			console.error('Unable to create token wall preview canvas: scene overlays are unavailable.');
			return;
		}
		canvas = document.createElement('canvas');
		canvas.id = 'token_wall_preview';
		canvas.className = 'TLA';
		canvas.width = tempCanvas.width;
		canvas.height = tempCanvas.height;
		canvas.style.zIndex = '24';
		canvas.style.pointerEvents = 'none';
		parent.appendChild(canvas);
	}
	const ctx = canvas.getContext('2d');
	if (!ctx) {
		console.error('Unable to draw token wall preview: 2D canvas context is unavailable.');
		return;
	}
	ctx.clearRect(0, 0, canvas.width, canvas.height);
	const sceneScale = parseFloat(window.CURRENT_SCENE_DATA.scale_factor) || 1;
	const lineWidth = Math.min(6, Math.max(6 / window.ZOOM / sceneScale, 1));
	const color = getTokenWallColor(token.options.tokenWall);
	ctx.save();
	ctx.filter = 'none';
	ctx.setLineDash([]);
	for (const boundary of getVisionBlockingTokenWalls()) {
		if (boundary.tokenId !== tokenId)
			continue;
		drawLine(ctx, boundary.a.x * sceneScale, boundary.a.y * sceneScale, boundary.b.x * sceneScale, boundary.b.y * sceneScale, color, lineWidth, sceneScale);
	}
	ctx.restore();
}

function door_note_icon(id){

	let doorButton = $(`.door-button[data-id='${id}']`);

	let x = doorButton.attr('data-x1');
	let y = doorButton.attr('data-y1');

	doorButton.find('.condition-container').remove();

	if (id in window.JOURNAL.notes && (window.DM || window.JOURNAL.notes[id].player == true)) {
			const conditionName = "note"
			const conditionContainer = $(`<div id='${conditionName}' class='condition-container' />`);
			const symbolImage = $("<img class='condition-img note-condition' src='" + window.EXTENSION_PATH + "assets/conditons/note.svg'/>");
			conditionContainer.append(symbolImage);
			conditionContainer.click(function(e){
				e.stopPropagation();
			})
			conditionContainer.dblclick(function(e){
				e.stopPropagation();
				window.JOURNAL.display_note(id);
			})

			doorButton.append(conditionContainer);




						
			let flyoutLocation = convert_point_from_map_to_view(parseInt(x), parseInt(y))
	
			let hoverNoteTimer;
			symbolImage.on({
				'mouseover': function(e){
					hoverNoteTimer = setTimeout(function () {
		            	build_and_display_sidebar_flyout(e.clientY, async function (flyout) {
							let noteHover = `<div>
								<div class="tooltip-header">
						       	 	<div class="tooltip-header-icon">
						            
							        	</div>
							        <div class="tooltip-header-text">
							            ${window.JOURNAL.notes[id].title}
							        </div>
							        <div class="tooltip-header-identifier tooltip-header-identifier-condition">
							           Note
							        </div>
					    		</div>
						   		<div class="tooltip-body note-text">
							        <div class="tooltip-body-description">
							            <div class="tooltip-body-description-text note-text">
							                ${window.JOURNAL.notes[id].text}
							            </div>
							        </div>
							    </div>
							</div>`
							setup_tooltip_flyout(flyout,  noteHover, ['note-flyout'], e, {id});						
				        });
		        	}, 500);		
				
				},
				'mouseout': function(e){
					clearTimeout(hoverNoteTimer)
				}
		
		    });
		}
}

function open_close_door(x1, y1, x2, y2, type=0){
	let doors = window.DRAWINGS.filter(d => (d[1] == "wall" && doorColorsArray.includes(d[2]) && d[3] == x1 && d[4] == y1 && d[5] == x2 && d[6] == y2)) 

	let color = ((/rgba.*0\.5\)/g).test(doors[0][2])) ? doorColors[type].closed : doorColors[type].open;
		
	

	window.DRAWINGS = window.DRAWINGS.filter(d => d != doors[0]);
		
	let data = ['line',
				 'wall',
				 color,
				 x1,
				 y1,
				 x2,
				 y2,
				 12,
				 doors[0][8],
				 doors[0][9],
				 (doors[0][10] != undefined ? doors[0][10] : ""),
				 (doors[0][11] != undefined ? doors[0][11] : "")
				];	
	window.DRAWINGS.push(data);
	pushWallUndo({
		undo: [[...data]],
		redo: [[...doors[0]]]
	})
	redraw_light_walls({wallsChanged: true});
	redraw_drawn_light(); // could limit this to point line of sight tool drawings
	redraw_drawings(); // could limit this to point line of sight tool drawings
	redraw_fog(); // could limit this to point line of sight tool drawings
	redraw_elev(); // could limit this to point line of sight tool drawings
	debounceLightChecks();
	sync_drawings({wallsChanged: true});						
}

function stop_drawing() {
	$("#reveal").css("background-color", "");
	window.MOUSEDOWN = false;
	if (window.drawTokenWallLine || window.drawTokenWallPolygon)
		clearTokenWallPreview();
	if (window.drawTokenWallLine) {
		delete window.drawingTokenWallTokenId;
		delete window.drawingTokenPolygonOption;
	}
	delete window.drawTokenWallLine;
	delete window.drawingTokenWallLineStart;
	let target = $("#temp_overlay, #fog_overlay, #VTT, #black_layer, #capture_mouse");
	target.css('cursor', '');
	target.off('mousedown touchstart', drawing_mousedown);
	target.off('mouseup touchend', drawing_mouseup);
	target.off('mousemove touchmove', drawing_mousemove);
	target.off('contextmenu', drawing_contextmenu);
	target.off('dblclick', drawing_dblclick);
	window.StoredWalls = [];
	window.wallToStore = [];
	window.selectedWalls = [];
	window.wallsBeingDragged = [];
	window.BEGIN_MOUSEX = undefined;
	window.BEGIN_MOUSEY = undefined;
}

/**
 * Checks if an RGBA value is fully transparent
 * @param {String} rgba String that represents a RGBA value
 * @returns {Boolean}
 */
function is_rgba_fully_transparent(rgba){
	return rgba.split(",")?.[3]?.trim().replace(")","") === "0"
}

/**
 * Snaps the given coordinates to the nearest grid intersection, based on the current scene data.
 * Supports square grids and includes offsets if they are defined. TODO vert and horz hex
 * 
 * @param {number} pointX - The X-coordinate to be snapped.
 * @param {number} pointY - The Y-coordinate to be snapped.
 * @returns {Array<number>} - The snapped [X, Y] coordinates.
 */
function get_snapped_coordinates(pointX, pointY) {

    if (window.CURRENT_SCENE_DATA.gridType == "1" || typeof window.CURRENT_SCENE_DATA.gridType == "undefined") {
        // Square grid
        const offsetX = parseFloat(window.CURRENT_SCENE_DATA.offsetx) || 0;
        const offsetY = parseFloat(window.CURRENT_SCENE_DATA.offsety) || 0;
        const gridWidth = parseFloat(window.CURRENT_SCENE_DATA.hpps)/2;
        const gridHeight = parseFloat(window.CURRENT_SCENE_DATA.vpps)/2;
        pointX = Math.round((pointX-offsetX) / gridWidth) * gridWidth + offsetX;
        pointY = Math.round((pointY-offsetY) / gridHeight) * gridHeight + offsetY;
    } else if (window.CURRENT_SCENE_DATA.gridType == "2" || window.CURRENT_SCENE_DATA.gridType == "3") {
        // Hex grid (vertical or horizontal)
        // todo: decide which points you want to snap to -- assume all vertices and center for now   
        [pointX, pointY] = getCurrentClosestHex(pointX, pointY, true, true);
    }

    return [pointX, pointY];
}

/**
 * Converts a cursor event to coordinates in the virtual tabletop, with optional snapping.
 * Snapping behavior is controlled by the global toggleSnap flag.
 * 
 * @param {Event} event - The cursor event (e.g., mouse or touch event).
 * @returns {Array<number>} - The calculated [X, Y] coordinates.
 */
function get_event_cursor_position(event, preventSnap = false) {
	preventSnap = preventSnap || window.DRAWFUNCTION === 'wall-trace';
    // Determine the cursor location from the event
    let eventLocation = {
        pageX: (event.touches) ? ((event.touches[0]) ? event.touches[0].pageX : event.changedTouches[0].pageX) : event.pageX,
        pageY: (event.touches) ? ((event.touches[0]) ? event.touches[0].pageY : event.changedTouches[0].pageY) : event.pageY,
    };

    // Convert to local coordinates
    let pointX = Math.round(((eventLocation.pageX - window.VTTMargin) * (1.0 / window.ZOOM)));
    let pointY = Math.round(((eventLocation.pageY - window.VTTMargin) * (1.0 / window.ZOOM)));


    // Apply snapping if enabled
    if (!preventSnap && ((window.toggleSnap && !window.toggleDrawingSnap) || (window.toggleDrawingSnap && !window.toggleSnap))) {
        [pointX, pointY] = get_snapped_coordinates(pointX, pointY);
    }

	if (!preventSnap && 
		(window.DRAWFUNCTION === 'wall' ||
			window.DRAWFUNCTION === 'token-wall-line' ||
			window.DRAWFUNCTION == 'wall-door' || 
			window.DRAWFUNCTION == 'wall-window') &&
	    (window.DRAWSHAPE === '3pointRound' ||
		    window.DRAWSHAPE === 'line' ||
			window.DRAWSHAPE === '3pointRect' ||
			window.DRAWSHAPE === 'rect') &&
	    window.SNAP_WALLS === true
    ) {
	    return wall_snap(pointX, pointY);
    }
	
    return [pointX, pointY];
}

function numToColor(num, alpha, max) {
    let valueAsPercentageOfMax = num / max;
	// actual max is 16777215 but represnts white so we will take a max that is
	// below this to avoid white
	let MAX_RGB_INT = 255;
	let valueFromMaxRgbInt = Math.floor(MAX_RGB_INT * valueAsPercentageOfMax);
	  
	  
	let blue = num < 0 ? Math.floor(MAX_RGB_INT * -1 * valueAsPercentageOfMax) : 0;
	let green = num < 0 ? Math.floor(MAX_RGB_INT * (1 + valueAsPercentageOfMax)) : Math.floor(MAX_RGB_INT * (1 - valueAsPercentageOfMax));
	let red =  num < 0 ? 0 : Math.floor(MAX_RGB_INT * valueAsPercentageOfMax);

  	return "rgba(" + red + "," + green + "," + blue + "," + alpha + ")";
}

//snap point to a near wall point
const [wall_snap, clear_wall_snap] = function () {
	let current_wall_snap_points = null;
	function clear_wall_snap() { current_wall_snap_points = null }
	function collect_wall_snap_points() {
		const ret = [];
		const adjustScale = window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion;
		const walls = window.DRAWINGS.filter(d => (d[1] == "wall" && d[0].includes("line")));
		for(let i=0; i<walls.length; i++){
			const adjustedScale =  walls[i][8]/adjustScale;
			ret.push([walls[i][3]/adjustedScale,walls[i][4]/adjustedScale]);
			ret.push([walls[i][5]/adjustedScale,walls[i][6]/adjustedScale]);		
		}
		// also snap to walls being drawn with shift or right click
		for(let i=0; i<window.StoredWalls.length; i++){
			ret.push([window.StoredWalls[i][0],window.StoredWalls[i][1]]);
			ret.push([window.StoredWalls[i][2],window.StoredWalls[i][3]]);		
		}
		return ret;
	}
	function wall_snap(x, y, limit, additionalPoints = []) {
		if(current_wall_snap_points === null) current_wall_snap_points = collect_wall_snap_points();
		    const zoom = Math.max(1, window.ZOOM);
			const minLimit = Math.min(window.CURRENT_SCENE_DATA.hpps/2, 15 * window.CURRENT_SCENE_DATA.scale_factor)/zoom
    		if(!limit) limit = Math.max(5, minLimit);
		for(const [px, py] of [...additionalPoints, ...current_wall_snap_points]) {
			const pdist = Math.sqrt(Math.pow(px - x,2) + Math.pow(py - y, 2));
			if(pdist < limit) {
				return [px, py];
			}
		}
		return [x, y];
	}
	return [wall_snap, clear_wall_snap];
}();

/**
 * Pulls information from menu's or buttons without menu's to set values used by
 * drawing mousemove, mousedown, mousecontext events
 * @param {Event} e
 * @returns
 */
function drawing_mousedown(e) {
	if($(e.target).is('#context-menu-layer, .context-menu-list'))
		return;
	// perform some cleanup of the canvas/objects
	if(e.button !== 2 && !window.MOUSEDOWN){
		clear_temp_canvas()
		WaypointManager.resetDefaultDrawStyle()
		WaypointManager.clearWaypoints(false)
	}
	const mousePosition = {
		clientX: (e.touches) ? e.touches[0].clientX : e.clientX,
		pageX: (e.touches) ? e.touches[0].pageX : e.pageX,
		clientY: (e.touches) ? e.touches[0].clientY : e.clientY,
		pageY: (e.touches) ? e.touches[0].pageY : e.pageY
	}
	// always draw unbaked drawings to the temp overlay
	let canvas = document.getElementById("temp_overlay");
	let context = canvas.getContext("2d");

	// get the data from the menu's/buttons
	const data = get_draw_data(e.data.clicked,  e.data.menu)
	// select modifies this line but never resets it, so reset it here
	// otherwise all drawings are dashed

	/*	commented out as it's not consistent and is confusing can reasses if we enable other options for grid over
	if(window.DRAWFUNCTION === 'measure') {
		$("#VTT").css('--grid-overlay-on-tmp', '1');
	}*/
	
	// these are generic values used by most drawing functionality
	window.LINEWIDTH = data.draw_line_width
	window.LINEBLUR = data.draw_line_hardness
	window.DRAWTYPE = (data.from == 'vision_menu') ? 'light' : data.fill
	window.DRAWCOLOR = data.background_color
	window.DRAWLOCATION = data.location
	window.DRAWSHAPE = window.drawAudioPolygon || window.drawTokenWallPolygon ? 'polygon' : window.drawTokenWallLine ? 'line' : data.shape;
	window.DRAWFUNCTION = window.drawAudioPolygon ? 'audio-polygon' : window.drawTokenWallPolygon ? 'token-wall-polygon' : window.drawTokenWallLine ? 'token-wall-line' : data.function;
	window.SNAP_WALLS = Boolean(data.snap_walls);
	//these are used with walls or elevation tool
	window.wallTop = data.wall_top_height;
	window.wallBottom = data.wall_base_height;
	window.mapElev = data.elev_height
	context.save();

	if(window.DRAWTYPE == 'dot'){
		context.setLineDash([data.draw_line_width, 3*data.draw_line_width])
	}
	else if(window.DRAWTYPE == 'dash'){
		context.setLineDash([5*data.draw_line_width, 5*data.draw_line_width])
	}
	else{
		context.setLineDash([])
	}


	window.DRAWDAYLIGHT = (data.from == 'vision_menu' && $('#daylight').hasClass('button-enabled'));

	// some functions don't have selectable features
	// such as colour / filltype so set them here
	if(window.DRAWFUNCTION === "reveal"){
		// semi transparent red
		window.DRAWCOLOR = "rgba(255, 0, 0, 0.5)"
		window.DRAWTYPE = "filled"
	}
	if(window.DRAWFUNCTION === "eraser"){
		if(window.DRAWTYPE == "border")
			window.DRAWTYPE = "filled"
	}
	else if (window.DRAWFUNCTION === "hide" || window.DRAWFUNCTION === "draw_text"){
		// semi transparent black
		window.DRAWCOLOR = "rgba(0, 0, 0, 0.5)"
		window.DRAWTYPE = "filled"
	}
	else if(window.DRAWFUNCTION === "wall" || window.DRAWFUNCTION === "wall-type-convert"){
		window.DRAWCOLOR = "rgba(0, 255, 0, 1)"
		if(data.object_wall !== undefined)
			window.DRAWCOLOR = "rgba(0, 180, 80, 1)"

		if(window.DRAWSHAPE == 'line')
			window.DRAWTYPE = "filled"
		window.LINEWIDTH = 6;
	}
	else if(window.DRAWFUNCTION === "wall-trace"){
		window.DRAWCOLOR = data.object_wall !== undefined ? "rgba(0, 180, 80, 1)" : "rgba(0, 255, 0, 1)";
		window.DRAWTYPE = "filled";
		window.LINEWIDTH = 6;
	}
	else if(window.DRAWFUNCTION === "token-wall-line"){
		const token = window.TOKEN_OBJECTS[window.drawingTokenWallTokenId];
		window.DRAWCOLOR = getTokenWallColor(token?.options.tokenWall);
		window.DRAWTYPE = "filled";
		window.LINEBLUR = 0;
		window.LINEWIDTH = 6;
	}
	else if(window.DRAWFUNCTION === "wall-door-convert" || window.DRAWFUNCTION === "wall-door" || window.DRAWFUNCTION === "door-door-convert"){
		window.HIDDENICONDOOR = data.hidden_icon
		window.DRAWCOLOR = doorColors[$('#door_types').val()].closed
		window.DRAWTYPE = (window.DRAWFUNCTION === "door-door-convert") ? 'border' : "filled"
		window.LINEWIDTH = 12;
	}
	else if(window.DRAWFUNCTION === "wall-edit"){
			const [pointX, pointY] = get_event_cursor_position(e)
			let pixeldata = window.selectedWallCtx.getImageData(pointX/window.CURRENT_SCENE_DATA.scale_factor, pointY/window.CURRENT_SCENE_DATA.scale_factor, 1, 1).data;
			window.rescalingWalls = false;
			if (pixeldata[0] >= 200 && pixeldata[1] >= 200 && pixeldata[2] >= 200){
				window.DraggingWallPoints = true;
				if(window.shiftHeld)
					window.rescalingWalls = true;
			}
			else{
				window.DraggingWallPoints = false;
			}
			window.DRAWCOLOR = "rgba(255, 255, 255, 1)"
			context.setLineDash([10, 5])
	}
	else if (window.DRAWFUNCTION === "select"){
		window.DRAWCOLOR = "rgba(255, 255, 255, 1)"
		context.setLineDash([10, 5])
		if (e.which == 1) {
			$("#capture_mouse").css('cursor', 'crosshair');
			$("#capture_mouse, #dragbox").css('z-index', '50');
		}		
	}
	else if(window.DRAWFUNCTION === 'elev'){
		let elevColorArr = window.elevHeights != undefined && Object.keys(window.elevHeights).length != 0 ? Object.values(window.elevHeights) : [50];
		let maxHeight = Math.max(...elevColorArr);
		let minHeight = Math.min(...elevColorArr);
		maxHeight = Math.max(Math.abs(minHeight), maxHeight);
		window.DRAWCOLOR = numToColor(window.mapElev, 0.8, maxHeight);
		window.DRAWTYPE = "filled"
		context.globalAlpha = 0.5;
	}
	
	if ($(".context-menu-list.context-menu-root ~ .context-menu-list.context-menu-root:visible, .body-rpgcharacter-sheet .context-menu-list.context-menu-root").length>0){
		return; // if context menu open as we are interacting with that, causes drawing behind if no return
	}

	if (window.DRAGGING && window.DRAWSHAPE != 'align')
		return;
	if (!e.touches && e.button != 0 && window.DRAWFUNCTION != "measure" && window.DRAWFUNCTION != "wall" && window.DRAWFUNCTION != "wall-door" && window.DRAWFUNCTION != "wall-window" )
		return; // right click for tools other than measure/wall drawings that have right click waypoints

	if (!e.touches && e.button == 0 && !shiftHeld && window.StoredWalls.length > 0 && (window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == "wall-door" || window.DRAWFUNCTION == "wall-window" ))
		return; // final point on waypointed wall - return and finish drawing

	if((window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == "wall-door" || window.DRAWFUNCTION == "wall-window") && window.MOUSEDOWN && window.wallToStore != undefined){
		if(window.StoredWalls == undefined){
			window.StoredWalls =[];
		}
		window.StoredWalls.push(window.wallToStore);
	}
	if ((!e.touches && e.button != 0 || (shiftHeld && window.StoredWalls.length > 0)) && (window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == "wall-door" || window.DRAWFUNCTION == "wall-window") && !window.MOUSEDOWN)
		return; // right click or shift click without left click being down

	if (shiftHeld == false || window.DRAWFUNCTION != 'select') {
		deselect_all_tokens();
	}
	
	clear_wall_snap();
	let [pointX, pointY] = get_event_cursor_position(e);
	if (window.DRAWFUNCTION === 'wall-trace' && window.SNAP_WALLS) {
		[pointX, pointY] = wall_snap(pointX, pointY);
	}
	const clickCount = e.detail ?? e.originalEvent?.detail ?? 0;
	if (window.DRAWFUNCTION === 'token-wall-line' && clickCount >= 2) {
		finishTokenWallLineDrawing(e);
		return;
	}
	if(window.DRAWSHAPE === "brush"){
		window.BEGIN_MOUSEX = pointX
		window.BEGIN_MOUSEY = pointY
		window.MOUSEDOWN = true;
		window.BRUSHWAIT = false;
		window.BRUSHPOINTS = [];
		window.BRUSHPOINTS.push({x:window.BEGIN_MOUSEX, y:window.BEGIN_MOUSEY});
		if (window.DRAWFUNCTION !== 'wall-trace') {
			window.BRUSHPOINTS.push({x:window.BEGIN_MOUSEX-1, y:window.BEGIN_MOUSEY-1});
			window.BRUSHPOINTS.push({x:window.BEGIN_MOUSEX+1, y:window.BEGIN_MOUSEY+1});
		}
		drawBrushstroke(context, window.BRUSHPOINTS,window.DRAWCOLOR,window.LINEWIDTH);
	}
	else if(window.DRAWSHAPE === 'brush-arrow'){
		window.BEGIN_MOUSEX = pointX
		window.BEGIN_MOUSEY = pointY
		window.MOUSEDOWN = true;
		window.BRUSHWAIT = false;
		window.BRUSHPOINTS = [];
		window.BRUSHPOINTS.push({x:window.BEGIN_MOUSEX, y:window.BEGIN_MOUSEY});
		// draw a dot
		window.BRUSHPOINTS.push({x:window.BEGIN_MOUSEX+1, y:window.BEGIN_MOUSEY+1});
		window.BRUSHPOINTS.push({x:window.BEGIN_MOUSEX-1, y:window.BEGIN_MOUSEY-1});
		drawBrushArrow(context, window.BRUSHPOINTS,window.DRAWCOLOR,window.LINEWIDTH, undefined, window.DRAWTYPE);
	}
	else if (window.DRAWSHAPE == "grid-brush"){
		window.BEGIN_MOUSEX = pointX
		window.BEGIN_MOUSEY = pointY
		window.MOUSEDOWN = true;
		window.BRUSHWAIT = false;
		window.BRUSHPOINTS = [];
		window.DRAWCOLOR = 'rgba(255,0,0,0.6)'
		window.temp_context.fillStyle = window.DRAWCOLOR;

		clear_temp_canvas()
		const gridWidth = window.CURRENT_SCENE_DATA.gridType == 1 ? window.CURRENT_SCENE_DATA.hpps : 0;
		const gridHeight = window.CURRENT_SCENE_DATA.gridType == 1 ? window.CURRENT_SCENE_DATA.vpps : 0;
		let { x, y } = snap_point_to_grid(window.BEGIN_MOUSEX-gridWidth/2, window.BEGIN_MOUSEY-gridHeight/2, true);
		if (window.CURRENT_SCENE_DATA.gridType == 1) {
			window.BRUSHPOINTS.push([Math.round(x), Math.round(y)])
		}
		else {
			const scaleX = window.CURRENT_SCENE_DATA.scaleAdjustment?.x != undefined ? window.CURRENT_SCENE_DATA.scaleAdjustment.x : 1;
			const scaleY = window.CURRENT_SCENE_DATA.scaleAdjustment?.y != undefined ? window.CURRENT_SCENE_DATA.scaleAdjustment.y : 1;
			const scale = window.CURRENT_SCENE_DATA.scale_factor || 1;
			window.BRUSHPOINTS.push([Math.round(x / scaleX / scale), Math.round(y / scaleY / scale)])
		} 
		window.BRUSHPOINTS = Array.from(new Set(window.BRUSHPOINTS.map(JSON.stringify)), JSON.parse)		
		

		if(window.CURRENT_SCENE_DATA.gridType == '1'){
			for(let i in window.BRUSHPOINTS){
				drawRect(window.temp_context, window.BRUSHPOINTS[i][0], window.BRUSHPOINTS[i][1], window.CURRENT_SCENE_DATA.hpps, window.CURRENT_SCENE_DATA.vpps, window.DRAWCOLOR, true, window.DRAWTYPE);
			}
		} else {
			window.temp_context.scale(window.CURRENT_SCENE_DATA.scaleAdjustment.x, window.CURRENT_SCENE_DATA.scaleAdjustment.y)
			for (let i in window.BRUSHPOINTS) {
				drawHexagon(window.temp_context, window.BRUSHPOINTS[i][0], window.BRUSHPOINTS[i][1])
			}
			window.temp_context.setTransform(1, 0, 0, 1, 0, 0);
		}
		

	}
	else if (window.DRAWSHAPE === "polygon") {
		if (window.BEGIN_MOUSEX && window.BEGIN_MOUSEX.length > 0) {
			if (
				isPointWithinDistance(
					{ x: window.BEGIN_MOUSEX[0]/window.CURRENT_SCENE_DATA.scale_factor, y: window.BEGIN_MOUSEY[0]/window.CURRENT_SCENE_DATA.scale_factor },
					{ x: pointX/window.CURRENT_SCENE_DATA.scale_factor , y: pointY/window.CURRENT_SCENE_DATA.scale_factor}
				)
			) {
				savePolygon(e);
				return;
			} else {
				window.BEGIN_MOUSEX.push(pointX);
				window.BEGIN_MOUSEY.push(pointY);
			}
		} else {
			window.BEGIN_MOUSEX = [pointX];
			window.BEGIN_MOUSEY = [pointY];
		}
		clear_temp_canvas()
		drawPolygon(context,
			joinPointsArray(
				window.BEGIN_MOUSEX,
				window.BEGIN_MOUSEY
			),
			window.DRAWCOLOR,
			window.DRAWTYPE === "filled",
			false,
			window.DRAWTYPE === "filled" ? 1 : window.LINEWIDTH,
		);
		drawClosingArea(context, window.BEGIN_MOUSEX[0], window.BEGIN_MOUSEY[0]);
	}
	else if (window.DRAWSHAPE === "3pointRect"){
		if (window.BEGIN_MOUSEX && window.BEGIN_MOUSEX.length > 0) {
			if (window.BEGIN_MOUSEX.length == 2) {
				window.BEGIN_MOUSEX.push(pointX);
				window.BEGIN_MOUSEY.push(pointY);
				save3PointRect(e);
				if(window.DRAWFUNCTION == 'wall')
					redraw_light_walls({clearCanvas: false});
				return;
			} else {
				window.BEGIN_MOUSEX.push(pointX);
				window.BEGIN_MOUSEY.push(pointY);
			}
		} else {
			window.BEGIN_MOUSEX = [pointX];
			window.BEGIN_MOUSEY = [pointY];
		}
		clear_temp_canvas()
		draw3PointRect(context,
			joinPointsArray(
				window.BEGIN_MOUSEX,
				window.BEGIN_MOUSEY
			),
			window.DRAWCOLOR,
			window.DRAWTYPE === "filled",
			false,
			window.DRAWTYPE === "filled" ? 1 : window.LINEWIDTH,
		);
	}
	else if (window.DRAWSHAPE === "3pointRound"){
		if (window.BEGIN_MOUSEX && window.BEGIN_MOUSEX.length > 0) {
			if (window.BEGIN_MOUSEX.length == 2) {
				window.BEGIN_MOUSEX.push(pointX);
				window.BEGIN_MOUSEY.push(pointY);
				save3PointRound(e);
				if(window.DRAWFUNCTION == 'wall')
					redraw_light_walls({clearCanvas: false});
				return;
			} else {
				window.BEGIN_MOUSEX.push(pointX);
				window.BEGIN_MOUSEY.push(pointY);
			}
		} else {
			window.BEGIN_MOUSEX = [pointX];
			window.BEGIN_MOUSEY = [pointY];
		}
		clear_temp_canvas()
		draw3PointRound(context,
				joinPointsArray(
					window.BEGIN_MOUSEX,
					window.BEGIN_MOUSEY
				),
				window.DRAWCOLOR,
				window.LINEWIDTH,
				pointX, pointY
		);
		
	}
	else if (window.DRAWFUNCTION === "draw_text"){
		window.BEGIN_MOUSEX = mousePosition.clientX;
		window.BEGIN_MOUSEY = mousePosition.clientY;
		window.MOUSEDOWN = true;
		window.MOUSEMOVEWAIT = false;
	}
	else if (window.DRAWFUNCTION === "token-wall-line") {
		const start = window.drawingTokenWallLineStart;
		window.BEGIN_MOUSEX = start ? start.x : pointX;
		window.BEGIN_MOUSEY = start ? start.y : pointY;
		window.MOUSEDOWN = true;
		window.MOUSEMOVEWAIT = false;
	}
	else if((window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == "wall-door" || window.DRAWFUNCTION == "wall-window") && window.wallToStore != undefined){
		if(window.wallToStore.length>0) {
			window.BEGIN_MOUSEX = window.wallToStore[2];
			window.BEGIN_MOUSEY = window.wallToStore[3];
			window.MOUSEDOWN = true;
			window.MOUSEMOVEWAIT = false;
		}
		else{
			window.BEGIN_MOUSEX = pointX
			window.BEGIN_MOUSEY = pointY
			window.MOUSEDOWN = true;
			window.MOUSEMOVEWAIT = false;
		}
	}
	else if(e.button !== 2 && !window.MOUSEDOWN && !WaypointManager.isMeasuring()){
		window.BEGIN_MOUSEX = pointX
		window.BEGIN_MOUSEY = pointY
		window.MOUSEDOWN = true;
		window.MOUSEMOVEWAIT = false;
	}


}

function drawing_dblclick(e) {
	if (window.DRAWFUNCTION !== 'token-wall-line')
		return;
	e.preventDefault();
	finishTokenWallLineDrawing(e);
}


/**
 * Draws the respective shape from window.DRAWSHAPE onto the screen
 *
 * @param {Event} e
 * @returns
 */
function drawing_mousemove(e) {

	if ((window.MOUSEMOVEWAIT && !['grid-brush'].includes(window.DRAWSHAPE)) || (window.DRAWFUNCTION === "select" && e.touches != undefined) ) {
		return;
	}
	// don't perform any drawing when dragging a token
	if ($(".ui-draggable-dragging").length > 0){
		return
	}
	 
	const [mouseX, mouseY] = get_event_cursor_position(e)

	

	const isFilled = window.DRAWTYPE === "filled" || window.DRAWTYPE === "light";
	const mouseMoveFps = Math.round((1000.0 / 24.0));
	if (window.MOUSEDOWN && window.DRAWFUNCTION === "select" && e.which == 1){
		//change cursor for "fullyInside" select mode
		$("#temp_overlay, #capture_mouse").css('cursor', (window.BEGIN_MOUSEY < mouseY) ? 'crosshair' : 'cell');
	}else{
		$("#temp_overlay, #capture_mouse").css('cursor', '');
	}


	window.MOUSEMOVEWAIT = true;
	setTimeout(function() {
		window.MOUSEMOVEWAIT = false;
	}, mouseMoveFps);

	const mousePosition = {
		clientX: (e.touches) ? e.touches[0].clientX : e.clientX,
		pageX: (e.touches) ? e.touches[0].pageX : e.pageX,
		clientY: (e.touches) ? e.touches[0].clientY : e.clientY,
		pageY: (e.touches) ? e.touches[0].pageY : e.pageY
	}
	if(!window.temp_context){
		window.temp_canvas = document.getElementById("temp_overlay");;
		window.temp_context = window.temp_canvas.getContext("2d");
	}
	window.temp_context.filter = window.LINEBLUR != undefined ? `blur(${window.LINEBLUR}px)` : `none`;
	if (window.DRAWFUNCTION === 'token-wall-line')
		window.temp_context.filter = 'none';
	if (!window.MOUSEDOWN && window.drawTokenWallLine && window.drawingTokenWallLineStart) {
		clear_temp_canvas();
		window.temp_context.filter = 'none';
		const lineWidth = Math.min(window.LINEWIDTH, Math.max(window.LINEWIDTH/window.ZOOM/window.CURRENT_SCENE_DATA.scale_factor, 1));
		drawLine(window.temp_context, window.drawingTokenWallLineStart.x, window.drawingTokenWallLineStart.y, mouseX, mouseY, window.DRAWCOLOR, lineWidth);
		return;
	}

	if (window.MOUSEDOWN || window.DRAWSHAPE === "brush") {
		if(window.DRAWFUNCTION != "measure" && !window.DRAGGING && window.DRAWSHAPE != "grid-brush")
			clear_temp_canvas()
		const width = mouseX - window.BEGIN_MOUSEX;
		const height = mouseY - window.BEGIN_MOUSEY;
		// bain todo why is this here?
		// if(window.DRAWSHAPE !== "brush")
		// {
		// 	redraw_fog();
		// }

		if (window.DRAWSHAPE == "rect") {
			if(window.DRAWFUNCTION == "draw_text")
			{	
				drawRect(window.temp_context,
					Math.round(((window.BEGIN_MOUSEX - window.VTTMargin + window.scrollX))) * (1.0 / window.ZOOM),
					Math.round(((window.BEGIN_MOUSEY - window.VTTMargin + window.scrollY))) * (1.0 / window.ZOOM),
					((mousePosition.clientX - window.VTTMargin + window.scrollX) * (1.0 / window.ZOOM)) - ((window.BEGIN_MOUSEX - window.VTTMargin + window.scrollX) * (1.0 / window.ZOOM)),
					((mousePosition.clientY - window.VTTMargin + window.scrollY) * (1.0 / window.ZOOM)) - ((window.BEGIN_MOUSEY - window.VTTMargin + window.scrollY) * (1.0 / window.ZOOM)),
					window.DRAWCOLOR,
					isFilled,
					window.LINEWIDTH);
			}
			else if(window.DRAWFUNCTION === "wall-door-convert" || window.DRAWFUNCTION === "wall-door" || window.DRAWFUNCTION === "door-door-convert"){
				drawRect(window.temp_context,
						window.BEGIN_MOUSEX,
						window.BEGIN_MOUSEY,
						width,
						height,
						window.DRAWCOLOR,
						isFilled,
						3,
						true);
			}
			else if(window.DRAWFUNCTION === "wall-eraser" || window.DRAWFUNCTION === "wall-height-convert" || window.DRAWFUNCTION === "wall-type-convert" || window.DRAWFUNCTION === "wall-door-convert"  || window.DRAWFUNCTION == "wall-eraser-one" || window.DRAWFUNCTION === "door-door-convert"){
				drawRect(window.temp_context,
						window.BEGIN_MOUSEX,
						window.BEGIN_MOUSEY,
						width,
						height,
						`rgba(255, 255, 255, 1)`,
						isFilled,
						3,
						undefined,
						true);
			}
			else if(window.DraggingWallPoints == true && window.DRAWFUNCTION == 'wall-edit'){
				
				const currentSceneScale = window.CURRENT_SCENE_DATA.scale_factor ? parseFloat(window.CURRENT_SCENE_DATA.scale_factor) : 1;
				
				
				const mouseDifX = mouseX - window.BEGIN_MOUSEX;
				const mouseDifY = mouseY - window.BEGIN_MOUSEY;
				
				const scaleAdjustFactor = window.BEGIN_MOUSEY/mouseY
			
						



				if(window.wallsBeingDragged.length == 0){
					for(let j = 0; j < window.DRAWINGS.length; j++){
						const wallData = window.selectedWalls.find(d => JSON.stringify(d.wall)==JSON.stringify(window.DRAWINGS[j]));
						const [pt1, pt2, tokenId] = [wallData?.pt1, wallData?.pt2, wallData?.tokenId]
						const scale = window.DRAWINGS[j][8]/window.CURRENT_SCENE_DATA.conversion;
						const newScale = window.DRAWINGS[j][8]/scaleAdjustFactor;
						if(wallData){
							window.wallsBeingDragged.push({'drawingIndex': j, 'pt1': pt1, 'pt2': pt2, 'wallScale': window.DRAWINGS[j][8], 'tokenId': tokenId})
						}
			
						if(window.rescalingWalls == true){
							if(pt1 != undefined || pt2 != undefined){
								window.DRAWINGS[j][8] *= scaleAdjustFactor;
								window.DRAWINGS[j][8] = Math.max(window.DRAWINGS[j][8], 0.1);
							}
						}
						else{
							if(pt1 != undefined){
								window.DRAWINGS[j][3] = (pt1.x + mouseDifX)*scale/currentSceneScale;
								window.DRAWINGS[j][4] = (pt1.y + mouseDifY)*scale/currentSceneScale;
							}
							if(pt2 != undefined){
								window.DRAWINGS[j][5] = (pt2.x + mouseDifX)*scale/currentSceneScale;
								window.DRAWINGS[j][6] = (pt2.y + mouseDifY)*scale/currentSceneScale;
							}
						}
						
					}
				}
				else{					
					for(let i=0; i<window.wallsBeingDragged.length; i++){
						const [pt1, pt2, drawIndex, tokenId] = [window.wallsBeingDragged[i].pt1, window.wallsBeingDragged[i].pt2, window.wallsBeingDragged[i].drawingIndex, window.wallsBeingDragged[i].tokenId]
						const scale = window.DRAWINGS[drawIndex][8]/window.CURRENT_SCENE_DATA.conversion;
						const originalScale = window.wallsBeingDragged[i].wallScale;
						if(window.rescalingWalls == true){	
							window.DRAWINGS[drawIndex][8] = originalScale*scaleAdjustFactor;
							window.DRAWINGS[drawIndex][8] = Math.max(window.DRAWINGS[drawIndex][8], 0.1);
						}
						else{
							if(pt1 != undefined){
								window.DRAWINGS[drawIndex][3] = (pt1.x + mouseDifX)*scale/currentSceneScale;
								window.DRAWINGS[drawIndex][4] = (pt1.y + mouseDifY)*scale/currentSceneScale;
							}
							if(pt2 != undefined){
								window.DRAWINGS[drawIndex][5] = (pt2.x + mouseDifX)*scale/currentSceneScale;
								window.DRAWINGS[drawIndex][6] = (pt2.y + mouseDifY)*scale/currentSceneScale;
							}
						}

					}
				}
				redraw_light_walls({editingWallPoints: true});
			}
			else{
				if (window.DRAWFUNCTION === "select" && e.button == 0){
					const selInside = (window.BEGIN_MOUSEY > mouseY)
					$("#capture_mouse").css('cursor', selInside ? 'crosshair' : 'cell');
					draw_select_box(window.BEGIN_MOUSEX,
							window.BEGIN_MOUSEY,
							width,
							height, selInside);
				} else {
					drawRect(window.temp_context,
						 window.BEGIN_MOUSEX,
						 window.BEGIN_MOUSEY,
						 width,
						 height,
						 window.DRAWCOLOR,
						 isFilled,
						 window.LINEWIDTH);
				}
			}
		}
		if (window.DRAWSHAPE === "text_erase") {
			// draw a rect that will be removed and replaced with an input box
			// when mouseup
			drawRect(window.temp_context,
					 window.BEGIN_MOUSEX,
					 window.BEGIN_MOUSEY,
					 width,
					 height,
					 window.DRAWCOLOR,
					 isFilled,
					 window.LINEWIDTH);
		}
		else if (window.DRAWSHAPE == "arc") {
			centerX = window.BEGIN_MOUSEX;
			centerY = window.BEGIN_MOUSEY;
			radius = Math.round(Math.sqrt(Math.pow(centerX - mouseX, 2) + Math.pow(centerY - mouseY, 2)));
			drawCircle(window.temp_context,
				       centerX,
					   centerY,
					   radius,
					   window.DRAWCOLOR,
					   isFilled,
					   window.LINEWIDTH);
		}
		else if (window.DRAWSHAPE == "cone") {
			drawCone(window.temp_context,
				     window.BEGIN_MOUSEX,
					 window.BEGIN_MOUSEY,
					 mouseX,
					 mouseY,
					 window.DRAWCOLOR,
					 isFilled,
					 window.LINEWIDTH);
		}
		else if (window.DRAWSHAPE == "line") {
			if(window.DRAWFUNCTION === "measure"){
				if(e.which === 1 || e.touches){					
					WaypointManager.cancelFadeout(true);
					WaypointManager.setCanvas(window.temp_canvas);
					WaypointManager.registerMouseMove(mouseX, mouseY);
					WaypointManager.storeWaypoint(WaypointManager.currentWaypointIndex, window.BEGIN_MOUSEX/window.CURRENT_SCENE_DATA.scale_factor, window.BEGIN_MOUSEY/window.CURRENT_SCENE_DATA.scale_factor, mouseX/window.CURRENT_SCENE_DATA.scale_factor, mouseY/window.CURRENT_SCENE_DATA.scale_factor);
					WaypointManager.draw();
					sendRulerPositionToPeers();
				}
			}else{
				let lineWidth = window.LINEWIDTH
				if(window.DRAWFUNCTION == 'wall' || window.DRAWFUNCTION == 'wall-door' || window.DRAWFUNCTION == 'wall-window' || window.DRAWFUNCTION == 'token-wall-line')
					lineWidth = Math.min(window.LINEWIDTH, Math.max(window.LINEWIDTH/window.ZOOM/window.CURRENT_SCENE_DATA.scale_factor, 1));
		
				drawLine(window.temp_context,
					window.BEGIN_MOUSEX,
					window.BEGIN_MOUSEY,
					mouseX,
					mouseY,
					window.DRAWCOLOR,
					lineWidth);
			}
			if(window.DRAWFUNCTION == 'wall' || window.DRAWFUNCTION == 'wall-door' || window.DRAWFUNCTION == 'wall-window'){
				window.wallToStore = [window.BEGIN_MOUSEX,window.BEGIN_MOUSEY, mouseX, mouseY];
				if(window.StoredWalls != undefined){
					const lineWidth = Math.min(window.LINEWIDTH, Math.max(window.LINEWIDTH/window.ZOOM/window.CURRENT_SCENE_DATA.scale_factor, 1));
		
					for(let wall in window.StoredWalls){
						drawLine(window.temp_context,
							window.StoredWalls[wall][0],
							window.StoredWalls[wall][1],
							window.StoredWalls[wall][2],
							window.StoredWalls[wall][3],
							window.DRAWCOLOR,
							lineWidth);
					}
				}
				
			}

		}
		else if (window.DRAWSHAPE == "brush"){
		
			// Only add a new point every 75ms to keep the drawing size low
			// Subtract mouseMoveFps from 75ms to avoid waiting too much
			if(Array.isArray(window.BRUSHPOINTS)) {
				const clonePoints = [...window.BRUSHPOINTS];
				if(window.MOUSEDOWN){
					clonePoints.push({x:mouseX, y:mouseY});
					clonePoints.push({x:mouseX-1, y:mouseY-1});
					clonePoints.push({x:mouseX+1, y:mouseY+1});
				}
					
				drawBrushstroke(window.temp_context, clonePoints, window.DRAWCOLOR, window.LINEWIDTH);
			}
			drawCircle(window.temp_context, mouseX, mouseY, window.LINEWIDTH/2*window.CURRENT_SCENE_DATA.scale_factor, '#fff8', true, 1);
			drawCircle(window.temp_context, mouseX, mouseY, window.LINEWIDTH/2*window.CURRENT_SCENE_DATA.scale_factor, '#000000ff', false, 1);
			

			if(!window.MOUSEDOWN || window.BRUSHWAIT)
				return;
			
			window.BRUSHPOINTS.push({x:mouseX, y:mouseY});
			window.BRUSHWAIT = true
			setTimeout(function() {
				window.BRUSHWAIT = false;
			}, 75);
		
			
		}
		else if(window.DRAWSHAPE == "brush-arrow"){
			// Only add a new point every 75ms to keep the drawing size low
			// Subtract mouseMoveFps from 75ms to avoid waiting too much
			if(!window.BRUSHWAIT)
			{

				window.BRUSHPOINTS.push({x:mouseX, y:mouseY});

				drawBrushArrow(window.temp_context, window.BRUSHPOINTS, window.DRAWCOLOR, window.LINEWIDTH, undefined, window.DRAWTYPE);

				window.BRUSHWAIT = true;
				if (mouseMoveFps < 75) {
					setTimeout(function() {
						window.BRUSHWAIT = false;
					}, (75 - mouseMoveFps));
				}	
			}
		}
		else if (window.DRAWSHAPE == "grid-brush"){
			window.temp_context.fillStyle = window.DRAWCOLOR;
			
			clear_temp_canvas()
			const gridWidth = window.CURRENT_SCENE_DATA.gridType == 1 ? window.CURRENT_SCENE_DATA.hpps : 0;
			const gridHeight = window.CURRENT_SCENE_DATA.gridType == 1 ? window.CURRENT_SCENE_DATA.vpps : 0;
			let { x, y } = snap_point_to_grid(mouseX-gridWidth/2, mouseY-gridHeight/2, true);
			
			if (window.CURRENT_SCENE_DATA.gridType == 1){
				window.BRUSHPOINTS.push([Math.round(x), Math.round(y)])
			}
			else{
				const scaleX = window.CURRENT_SCENE_DATA.scaleAdjustment?.x != undefined ? window.CURRENT_SCENE_DATA.scaleAdjustment.x : 1;
				const scaleY = window.CURRENT_SCENE_DATA.scaleAdjustment?.y != undefined ? window.CURRENT_SCENE_DATA.scaleAdjustment.y : 1;
				const scale = window.CURRENT_SCENE_DATA.scale_factor || 1;
				window.BRUSHPOINTS.push([Math.round(x / scaleX / scale), Math.round(y / scaleY / scale)])
			}
			window.BRUSHPOINTS = Array.from(new Set(window.BRUSHPOINTS.map(JSON.stringify)), JSON.parse)

			if (window.CURRENT_SCENE_DATA.gridType == '1') {
				for (let i in window.BRUSHPOINTS) {
					drawRect(window.temp_context, window.BRUSHPOINTS[i][0], window.BRUSHPOINTS[i][1], window.CURRENT_SCENE_DATA.hpps, window.CURRENT_SCENE_DATA.vpps, window.DRAWCOLOR, true, window.DRAWTYPE);
				}
			} else {
				window.temp_context.scale(window.CURRENT_SCENE_DATA.scaleAdjustment.x, window.CURRENT_SCENE_DATA.scaleAdjustment.y)
				for (let i in window.BRUSHPOINTS) {
					drawHexagon(window.temp_context, window.BRUSHPOINTS[i][0], window.BRUSHPOINTS[i][1])
				}
				window.temp_context.setTransform(1, 0, 0, 1, 0, 0);
			}
		}
	}
			
	

	else if (window.DRAWSHAPE === "polygon" &&
		window.BEGIN_MOUSEX && window.BEGIN_MOUSEX.length > 0) {
		clear_temp_canvas()
		WaypointManager.setCanvas(window.temp_canvas);
		WaypointManager.cancelFadeout()
		drawPolygon( window.temp_context,
			joinPointsArray(
				window.BEGIN_MOUSEX,
				window.BEGIN_MOUSEY
			),
			window.DRAWCOLOR,
			isFilled,
			isFilled ? 1 : window.LINEWIDTH,
			mouseX,
			mouseY
		);
		drawClosingArea(window.temp_context,window.BEGIN_MOUSEX[0], window.BEGIN_MOUSEY[0], !isNaN(window.DRAWFUNCTION));
	}
	else if (window.DRAWSHAPE === "3pointRect" &&
		window.BEGIN_MOUSEX && window.BEGIN_MOUSEX.length > 0) {
		clear_temp_canvas()
		WaypointManager.setCanvas(window.temp_canvas);
		WaypointManager.cancelFadeout()
		draw3PointRect( window.temp_context,
			joinPointsArray(
				window.BEGIN_MOUSEX,
				window.BEGIN_MOUSEY
			),
			window.DRAWCOLOR,
			isFilled,
			isFilled ? 1 : window.LINEWIDTH,
			mouseX,
			mouseY
		);
	}
	else if (window.DRAWSHAPE === "3pointRound" &&
		 window.BEGIN_MOUSEX && window.BEGIN_MOUSEX.length > 0) {
		clear_temp_canvas();
		WaypointManager.setCanvas(window.temp_canvas);
		WaypointManager.cancelFadeout()
		draw3PointRound( window.temp_context,
			joinPointsArray(
				window.BEGIN_MOUSEX,
				window.BEGIN_MOUSEY
			),
			window.DRAWCOLOR,
			window.LINEWIDTH,
			mouseX,
			mouseY
		);
	}
	

	
	
}

function intersectsRotatedSquare(rect, cx, cy, w, angle) {
    const rad = -angle * (Math.PI / 180);
    const rectCX = rect.x + rect.width / 2;
    const rectCY = rect.y + rect.height / 2;
    const dx = rectCX - cx;
    const dy = rectCY - cy;
    const localRectX = dx * Math.cos(rad) - dy * Math.sin(rad);
    const localRectY = dx * Math.sin(rad) + dy * Math.cos(rad);
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const localRectW = rect.width * cos + rect.height * sin;
    const localRectH = rect.width * sin + rect.height * cos;
    const halfW = w / 2;
    const halfRectW = localRectW / 2;
    const halfRectH = localRectH / 2;
    return Math.abs(localRectX) <= (halfW + halfRectW) &&
           Math.abs(localRectY) <= (halfW + halfRectH);
}
function isRotatedSquareInsideRect(rect, cx, cy, w, angle) {
    const rad = angle * (Math.PI / 180);
    const halfW = w / 2;
    const _cos = Math.cos(rad);
    const _sin = Math.sin(rad);
    const corners = [
        { x: -halfW, y: -halfW },
        { x:  halfW, y: -halfW },
        { x:  halfW, y:  halfW },
        { x: -halfW, y:  halfW }
    ];
    const rectRight = rect.x + rect.width;
    const rectBottom = rect.y + rect.height;
    for (let i = 0; i < corners.length; i++) {
        const rotatedX = corners[i].x * _cos - corners[i].y * _sin;
        const rotatedY = corners[i].x * _sin + corners[i].y * _cos;
        const worldX = rotatedX + cx;
        const worldY = rotatedY + cy;
        if (worldX < rect.x || worldX > rectRight || 
            worldY < rect.y || worldY > rectBottom) {
            return false; // point outside
        }
    }
    return true;
}

/**
 * Drawing finished (most of the time) set the final shape into window.DRAWING/windo.REVEAL
 * then call redraw functions and sync functions
 * @param {Event} e
 * @returns
 */
function drawing_mouseup(e) {
	hide_select_box();
	//$("#VTT").css('--grid-overlay-on-tmp', '0');	commented out as it's not consistent and is confusing can reasses if we enable other options for grid over
	
	// ignore this if we're dragging a token
	if ($(".ui-draggable-dragging:not([data-clone-id])").length > 0) {
		$(".ui-draggable-dragging:not([data-clone-id])").toggleClass('.ui-draggable-dragging', false);
		return
	}

	if(!window.MOUSEDOWN || (window.DRAWFUNCTION === "select" && e.touches != undefined))
		return;
	if (window.DRAWSHAPE == "3pointRect" || ((shiftHeld || (!e.touches && e.button != 0))  && ((window.DRAWFUNCTION == "wall" && window.DRAWSHAPE != 'rect')|| window.DRAWFUNCTION == "wall-door" || window.DRAWFUNCTION == 'wall-window'))){
		return;
	}

	const mousePosition = {
		clientX: (e.touches) ? ((e.touches[0]) ? e.touches[0].clientX : e.changedTouches[0].clientX) : e.clientX,
		pageX: (e.touches) ? ((e.touches[0]) ? e.touches[0].pageX : e.changedTouches[0].pageX) : e.pageX,
		clientY: (e.touches) ? ((e.touches[0]) ? e.touches[0].clientY : e.changedTouches[0].clientY) : e.clientY,
		pageY: (e.touches) ? ((e.touches[0]) ? e.touches[0].pageY : e.changedTouches[0].pageY) : e.pageY,
	}
	let [mouseX, mouseY] = get_event_cursor_position(e)
	if (window.DRAWFUNCTION === 'wall-trace' && window.SNAP_WALLS) {
		const firstPoint = window.BRUSHPOINTS?.[0];
		[mouseX, mouseY] = wall_snap(
			mouseX,
			mouseY,
			undefined,
			firstPoint ? [[firstPoint.x, firstPoint.y]] : []
		);
	}
	// Return early from this function if we are measuring and have hit the right mouse button
	if (window.DRAWFUNCTION == "measure" && e.button == 2) {
		if(window.MOUSEDOWN && WaypointManager.isMeasuring()) {
			WaypointManager.checkNewWaypoint(mouseX, mouseY);
		}
		return;
	}

	// ignore if right mouse buttons for the following
	if((window.DRAWFUNCTION == "draw" ||
		window.DRAWFUNCTION == "reveal" ||
		window.DRAWFUNCTION == "hide" ||
		window.DRAWFUNCTION == "draw_text" ||
		window.DRAWFUNCTION === "select" || 
		window.DRAWFUNCTION == "elev" || 
		window.DRAWFUNCTION == "audio-polygon" ||
		window.DRAWFUNCTION == "token-wall-polygon" ||
		window.DRAWFUNCTION == "token-wall-line" ||
		window.DRAWFUNCTION == "wall-trace") && e.which !== 1 && !e.touches)
	{
		return;
	}

	// ignore middle-mouse clicks
	if(e.which == 2)
	{
		return;
	}
	// restore to what it looked like when first clicked
	// but not polygons as they have a close box to clear and then save
	// measure gets special treatment later on in this function
	if (window.DRAWSHAPE !== "polygon" && window.DRAWFUNCTION !== "measure" && (window.DRAWFUNCTION != "wall" && !window.shiftHeld || window.DRAWSHAPE == 'rect') || (window.DRAWFUNCTION == "wall" && !window.shiftHeld))  {
		clear_temp_canvas()
	}

	if (window.DRAWFUNCTION === 'select') {
		$("#capture_mouse").css('cursor', '');
	}
	if(e.button !== 2 && window.DRAWFUNCTION != 'wall')
		window.MOUSEDOWN = false;
	const width = mouseX - window.BEGIN_MOUSEX;
	const height = mouseY - window.BEGIN_MOUSEY;
	// data is modified by each shape/function but as a starting point fill it up
	const hidden = (Boolean(window.HIDDENICONDOOR) == true);
	let data = ['',
		 window.DRAWTYPE,
		 (window.DRAWDAYLIGHT) ? window.DRAWDAYLIGHT : window.DRAWCOLOR,
		 window.BEGIN_MOUSEX,
		 window.BEGIN_MOUSEY,
		 width,
		 height,
		 window.LINEWIDTH,
		 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
		 window.DRAWLOCATION];

	if (window.DRAWFUNCTION === 'wall-trace') {
		window.MOUSEDOWN = false;
		const walls = create_walls_from_trace([...(window.BRUSHPOINTS ?? []), {x: mouseX, y: mouseY}]);
		if (walls.length) {
			window.DRAWINGS.push(...walls);
			pushWallUndo({undo: walls.map(wall => [...wall])});
			redraw_light_walls({wallsChanged: true});
			redraw_light();
			redraw_fog();
			redraw_elev();
			redraw_drawn_light();
			redraw_drawings();
			sync_drawings({wallsChanged: true});
		}
	}
	else if (window.DRAWFUNCTION === 'token-wall-line') {
		saveTokenWallLine(e, mouseX, mouseY);
		return;
	}


	if ((window.DRAWFUNCTION !== "select" && window.DRAWFUNCTION !== "measure") &&
		(window.DRAWFUNCTION === "draw" || window.DRAWFUNCTION === "elev" || window.DRAWFUNCTION === 'wall' || window.DRAWFUNCTION == 'wall-door' || window.DRAWFUNCTION == 'wall-window' )){
		switch (window.DRAWSHAPE) {
			case "line":
				data[0] = "line"
				data[5] = mouseX
				data[6] = mouseY
				break
			case "rect":
				data[0] = "rect"
				break;
			case "arc":
				const centerX = window.BEGIN_MOUSEX;
				const centerY = window.BEGIN_MOUSEY;
				const radius = Math.round(Math.sqrt(Math.pow(centerX - mouseX, 2) + Math.pow(centerY - mouseY, 2)));
				data[0] = "arc"
				data[3] = centerX
				data[4] = centerY
				data[5] = radius
				data[6] = null
				break;
			case "cone":
				data[0] = "cone"
				data[5] = mouseX
				data[6] = mouseY
				break;
			case "brush":
				window.BRUSHPOINTS.push({x:mouseX, y:mouseY});
				window.BRUSHPOINTS.push({x:mouseX-1, y:mouseY-1});
				window.BRUSHPOINTS.push({x:mouseX+1, y:mouseY+1});
				data[0] = "brush"
				data[3] = window.BRUSHPOINTS
				data[4] = null
				data[5] = null
				data[6] = null
				break;
			case "brush-arrow":
				data[0] = "brush-arrow"
				data[3] = window.BRUSHPOINTS
				data[4] = null
				data[5] = null
				data[6] = null
				break;
			case "grid-brush":
				data[0] = "grid-brush"
				data[3] = Array.from(new Set(window.BRUSHPOINTS.map(JSON.stringify)), JSON.parse)
				data[4] = null
				data[5] = null
				data[6] = window.CURRENT_SCENE_DATA.scale_factor
				break;
			case "paint-bucket":
				data[0] = "paint-bucket"
				data[7] = 0
			default:
				break;
		}
		switch(window.DRAWFUNCTION){
		case 'wall':
			data[1] = "wall"
			data[10] = window.wallBottom
			data[11] = window.wallTop
			break;
		case 'wall-door':
			data[1] = "wall"
			data[9] = hidden
			data[10] = window.wallBottom
			data[11] = window.wallTop
			break;
		case 'wall-window':
			data[1] = "wall"
			data[10] = window.wallBottom
			data[11] = window.wallTop
			break;
		case 'elev':
			data[1] = "elev"
			data[2] = window.mapElev
		default:
			break;
		}
		if(window.DRAWFUNCTION == 'draw' && window.LINEBLUR != undefined){
			data[10] = window.LINEBLUR;
		}
		if(window.DRAWTYPE == 'light' && window.DRAWSHAPE == 'paint-bucket'){
			data[5] = $('#bucket_radius1').val() != '' ? parseFloat($('#bucket_radius1').val()) : 10000;
			data[6] = $('#bucket_radius2').val() != '' ? parseFloat($('#bucket_radius2').val()) : 0;
		}
		let undoArray =[];
		if(window.DRAWFUNCTION == 'wall' && window.DRAWSHAPE == 'rect'){
			let rectLine = {
				rx: window.BEGIN_MOUSEX,
				ry: window.BEGIN_MOUSEY,		
				rw: width,
				rh: height
			};
			let line1 = ['line',
				"wall",
				window.DRAWCOLOR,
				rectLine.rx,
				rectLine.ry,
				rectLine.rx,
				rectLine.ry + rectLine.rh,
				window.LINEWIDTH,
				window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				0,
				window.wallBottom,
				window.wallTop];
			window.DRAWINGS.push(line1);

			let line2 = ['line',
				"wall",
				window.DRAWCOLOR,
				rectLine.rx,
				rectLine.ry,
				rectLine.rx + rectLine.rw,
				rectLine.ry,
				window.LINEWIDTH,
				window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				0,
				window.wallBottom,
				window.wallTop];
			window.DRAWINGS.push(line2);
			let line3 = ['line',
				"wall",
				window.DRAWCOLOR,
				rectLine.rx + rectLine.rw,
				rectLine.ry,
				rectLine.rx + rectLine.rw,
				rectLine.ry + rectLine.rh,
				window.LINEWIDTH,
				window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				0,
				window.wallBottom,
				window.wallTop];
			window.DRAWINGS.push(line3);
			let line4 = ['line',
				"wall",
				 window.DRAWCOLOR,
				 rectLine.rx,
				 rectLine.ry + rectLine.rh,
				 rectLine.rx + rectLine.rw,
				 rectLine.ry + rectLine.rh,
				 window.LINEWIDTH,
				 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				 0,
				 window.wallBottom,
				 window.wallTop];
			window.DRAWINGS.push(line4);

			pushWallUndo({
				undo: [[...line1], [...line2], [...line3], [...line4]]
			});
		}
		else{
			window.DRAWINGS.push(data);
			if(window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == 'wall-door'){
				undoArray.push([...data]);
			}
		}

		if(window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == 'wall-door' ){
			if ( e.button == 2) {
				return;
			}
			for(let walls=0; walls<window.StoredWalls.length; walls++){
					data = ['line',
						"wall",
						window.DRAWCOLOR,
						window.StoredWalls[walls][0],
						window.StoredWalls[walls][1],
						window.StoredWalls[walls][2],
						window.StoredWalls[walls][3],
						window.LINEWIDTH,
						window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						hidden,
						window.wallBottom,
				 		window.wallTop];
					window.DRAWINGS.push(data);
					pushWallUndo({
						undo: [[...data]]
					});
			}
			if(undoArray.length > 0){
				pushWallUndo({
					undo: [...undoArray]
				});
			}

			window.StoredWalls = [];
			window.wallToStore = [];
			window.MOUSEDOWN = false;
			redraw_light_walls({wallsChanged:true});
			redraw_light();
			redraw_fog(); // could limit this to point line of sight tool drawings
		}
		if($('#portal_config_window').length>0){
			open_portal_config();
		}
		redraw_elev();
		redraw_drawn_light();
		redraw_drawings();
		sync_drawings({wallsChanged:window.DRAWFUNCTION == "wall" || window.DRAWFUNCTION == 'wall-door'});
	}
	else if (window.DRAWFUNCTION === "eraser"){
		if (window.DRAWSHAPE === "rect"){
			data[0] = "eraser"
			if (window.LINEBLUR != undefined) {
				data[10] = window.LINEBLUR;
			}
			window.DRAWINGS.push(data);
			redraw_drawn_light();
			redraw_drawings();

		}
		else if (window.DRAWSHAPE === "text_erase"){
			// text eraser lives on a different overlay and thus can't just be eraser
			let c = 0;
			let svgTextArray = $('#text_div svg');
			for (svgText in svgTextArray) {
				let curr = svgTextArray[svgText].id;

				if($("#text_div svg[id='" + curr+ "'] text")[0] == undefined)
					continue;
				let textImageRect = $("#text_div svg[id='" + curr+ "'] text")[0].getBoundingClientRect();	

				
				let texttop = (parseInt(textImageRect.top) + window.scrollY - window.VTTMargin) * (1.0 / window.ZOOM);
				let textleft = (parseInt(textImageRect.left)  + window.scrollX - window.VTTMargin) * (1.0 / window.ZOOM);
				let textright = (parseInt(textImageRect.right) + window.scrollX - window.VTTMargin) * (1.0 / window.ZOOM);
				let textbottom = (parseInt(textImageRect.bottom) + window.scrollY - window.VTTMargin) * (1.0 / window.ZOOM);
				let scaledRemainderTop = (textbottom-texttop-textImageRect.height)/2;
				let scaledRemainderLeft = (textright-textleft-textImageRect.width)/2;

				if (Math.min(window.BEGIN_MOUSEY, mouseY, textbottom-scaledRemainderTop) == textbottom-scaledRemainderTop || Math.max(window.BEGIN_MOUSEY, mouseY, texttop+scaledRemainderTop) == texttop+scaledRemainderTop)
					continue;
				if (Math.min(window.BEGIN_MOUSEX, mouseX, textright-scaledRemainderLeft) == textright-scaledRemainderLeft || Math.max(window.BEGIN_MOUSEX, mouseX, textleft+scaledRemainderLeft) == textleft+scaledRemainderLeft)
					continue;

				c++;
				// TOKEN IS INSIDE THE SELECTION
				$("#text_div svg[id='" + curr + "']").remove();
				window.DRAWINGS = window.DRAWINGS.filter(d => d[9] != curr);

			}
		}

		sync_drawings();

	}		
	else if (window.DRAWFUNCTION === "wall-eraser" || window.DRAWFUNCTION === "wall-height-convert" || window.DRAWFUNCTION === "wall-type-convert" || window.DRAWFUNCTION === "wall-door-convert"  || window.DRAWFUNCTION == "wall-eraser-one" || window.DRAWFUNCTION === "door-door-convert"){
		let walls = window.DRAWINGS.filter(d => (d[1] == "wall" && d[0].includes("line")));
		let rectLine = {
			rx: window.BEGIN_MOUSEX,
			ry: window.BEGIN_MOUSEY,		
			rw: width,
			rh: height
		};
		let intersectingWalls = [];
		let wallLine = [];
		let undoArray = [];
		let redoArray = [];
		for(let i=0; i<walls.length; i++){
			if(!doorColorsArray.includes(walls[i][2]) && window.DRAWFUNCTION === "door-door-convert")
				continue;
			if(doorColorsArray.includes(walls[i][2]) && window.DRAWFUNCTION === "wall-type-convert")
				continue;
			let wallInitialScale = walls[i][8];
			let scale_factor = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1;
			let adjustedScale = walls[i][8]/window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion;

			

			if(walls[i][3] < walls[i][5] && walls[i][4] < walls[i][6] ){
				wallLine = [{
					a: {
						x: walls[i][3]/adjustedScale,
						y: walls[i][4]/adjustedScale
					},
					b: {
						x: walls[i][5]/adjustedScale,
						y: walls[i][6]/adjustedScale
					}			
				}]
			}
			else{
				wallLine = [{
					a: {
						x: walls[i][5]/adjustedScale,
						y: walls[i][6]/adjustedScale	
					},
					b: {x: walls[i][3]/adjustedScale,
						y: walls[i][4]/adjustedScale					
					}			
				}]
			}
			let eraserToRight  = rectLine.rw > 0;
			let eraserToBottom = rectLine.rh > 0;
			let left;
			let right;
			let top;
			let bottom;

			if(!eraserToRight){
				rectLine.rx = rectLine.rx + rectLine.rw;
				rectLine.rw = Math.abs(rectLine.rw);
			}
			if(!eraserToBottom){
				rectLine.ry = rectLine.ry + rectLine.rh;
				rectLine.rh = Math.abs(rectLine.rh);
			}

			left = lineLine(wallLine[0].a.x,wallLine[0].a.y,wallLine[0].b.x,wallLine[0].b.y, rectLine.rx,rectLine.ry,rectLine.rx, rectLine.ry+rectLine.rh);
			right = lineLine(wallLine[0].a.x,wallLine[0].a.y,wallLine[0].b.x,wallLine[0].b.y, rectLine.rx+rectLine.rw,rectLine.ry, rectLine.rx+rectLine.rw,rectLine.ry+rectLine.rh);
			

			top = lineLine(wallLine[0].a.x,wallLine[0].a.y,wallLine[0].b.x,wallLine[0].b.y, rectLine.rx,rectLine.ry,rectLine.rx+rectLine.rw,rectLine.ry);
			bottom = lineLine(wallLine[0].a.x,wallLine[0].a.y,wallLine[0].b.x,wallLine[0].b.y, rectLine.rx,rectLine.ry+rectLine.rh, rectLine.rx+rectLine.rw,rectLine.ry+rectLine.rh);
		
		
			let fullyInside;
			let xInside; 
			let yInside;
			
			xInside = (rectLine.rx <= wallLine[0].a.x) && (rectLine.rx <= wallLine[0].b.x) && (rectLine.rx+rectLine.rw >= wallLine[0].b.x ) && (rectLine.rx+rectLine.rw >= wallLine[0].a.x )		
			yInside = (rectLine.ry <= wallLine[0].a.y) && (rectLine.ry <= wallLine[0].b.y) && (rectLine.ry+rectLine.rh >= wallLine[0].b.y ) && (rectLine.ry+rectLine.rh >= wallLine[0].a.y )
			
			if(Array.isArray(left?.x)){
				left.x = left.x.sort((n1,n2) => n2-n1)[2]
			}
			if(Array.isArray(right?.x)){
				right.x = right.x.sort((n1,n2) => n2-n1)[1]
			}
			if(Array.isArray(top?.y)){
				top.y = top.y.sort((n1,n2) => n2-n1)[2]
			}
			if(Array.isArray(bottom?.y)){
				bottom.y = bottom.y.sort((n1,n2) => n2-n1)[1]
			}


			fullyInside = (yInside &&  xInside);
			const onePixel = (top.y == bottom.y && (Array.isArray(left?.y) || Array.isArray(right?.y))) || (left.x == right.x && (Array.isArray(top?.x) || Array.isArray(bottom?.x)))
	


			if(fullyInside || (!onePixel && (left != false || right != false || top != false || bottom != false))){
				if(window.DRAWFUNCTION == "wall-eraser-one" || window.DRAWFUNCTION === "door-door-convert" || window.DRAWFUNCTION == 'wall-height-convert' || window.DRAWFUNCTION == 'wall-type-convert'){
					fullyInside = true;
				}
				let wallColor;
				let wallBottom;
				let wallTop;
				let wallHidden;
				let wallWidth;
				for(let j = 0; j < window.DRAWINGS.length; j++){
					if(window.DRAWINGS[j][1] == ("wall") && window.DRAWINGS[j][0] == ("line") && window.DRAWINGS[j][3] == walls[i][3] && window.DRAWINGS[j][4] == walls[i][4] && window.DRAWINGS[j][5] == walls[i][5] && window.DRAWINGS[j][6] == walls[i][6]){
						
						let doorButton = $(`.door-button[data-x1='${window.DRAWINGS[j][3]}'][data-y1='${window.DRAWINGS[j][4]}'][data-x2='${window.DRAWINGS[j][5]}'][data-y2='${window.DRAWINGS[j][6]}']`);
				
						if(doorButton){
							doorButton.remove();
						}		
						if(window.DRAWFUNCTION === "door-door-convert"){
							redoArray.push([...window.DRAWINGS[j]]);
							window.DRAWINGS[j][2] = window.DRAWCOLOR;
							undoArray.push([...window.DRAWINGS[j]]);
							break;
						}
						else if(window.DRAWFUNCTION == 'wall-height-convert'){
							redoArray.push([...window.DRAWINGS[j]]);
							window.DRAWINGS[j][10] = window.wallBottom;
							window.DRAWINGS[j][11] = window.wallTop;
							undoArray.push([...window.DRAWINGS[j]]);
							break;
						} else if(window.DRAWFUNCTION == 'wall-type-convert'){
							redoArray.push([...window.DRAWINGS[j]]);
							window.DRAWINGS[j][2] = window.DRAWCOLOR;
							undoArray.push([...window.DRAWINGS[j]]); 
							break;
						} 

						let wallId = doorButton.attr('data-id');						
						if(window.TOKEN_OBJECTS[wallId]){						
							window.TOKEN_OBJECTS[wallId].delete(true)				
						}	
						
						wallColor = window.DRAWINGS[j][2];
						wallWidth = window.DRAWINGS[j][7];
						wallHidden = window.DRAWINGS[j][9];
						wallBottom = window.DRAWINGS[j][10];
						wallTop = window.DRAWINGS[j][11];
						redoArray.push([...window.DRAWINGS[j]]);
						window.DRAWINGS.splice(j, 1);
						break;
					}
				}

				if(!fullyInside){
					intersectingWalls.push({
						wallLine: wallLine[0],
						left: left,
						right: right,
						top: top,
						bottom: bottom
					});
					let x1;
					let x2;
					let y1;
					let y2;
	
					if(left != false && !Array.isArray(left?.y)){
						if(wallLine[0].b.x > wallLine[0].a.x){
							x1 = (wallLine[0].a.x);
							y1 = (wallLine[0].a.y);
						}
						else{
							x1 = (wallLine[0].b.x);
							y1 = (wallLine[0].b.y);
						}	
						x2 = left.x;
						y2 = left.y;
						let data = ['line',
						 'wall',
						 wallColor,
						 x1,
						 y1,
						 x2,
						 y2,
						 wallWidth,
						 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						 wallHidden, 
						 wallBottom, 
						 wallTop];	
						window.DRAWINGS.push(data);
						undoArray.push([...data]);
					}	
					if(right != false && !Array.isArray(right?.y)){
						if(wallLine[0].b.x > wallLine[0].a.x){
							x1 = (wallLine[0].b.x);
							y1 = (wallLine[0].b.y);
						}
						else{
							x1 = (wallLine[0].a.x);
							y1 = (wallLine[0].a.y);
						}	
						
						x2 = right.x;
						y2 = right.y;
						let data = ['line',
						 'wall',
						 wallColor,
						 x1,
						 y1,
						 x2,
						 y2,
						 wallWidth,
						 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						 wallHidden, 
						 wallBottom, 
						 wallTop
						 ];	
						window.DRAWINGS.push(data);	
						undoArray.push([...data]);			
					}
					if(top != false && !Array.isArray(top?.x)){
						if(wallLine[0].a.y > wallLine[0].b.y){
							x1 = (wallLine[0].b.x);
							y1 = (wallLine[0].b.y);
						}
						else{
							x1 = (wallLine[0].a.x);
							y1 = (wallLine[0].a.y);
						}
						x2 = top.x;
						y2 = top.y;
						let data = ['line',
						 'wall',
						 wallColor,
						 x1,
						 y1,
						 x2,
						 y2,
						 wallWidth,
						 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						 wallHidden, 
						 wallBottom, 
						 wallTop
						 ];	
						window.DRAWINGS.push(data);
						undoArray.push([...data]);
					
					}
					if(bottom != false && !Array.isArray(bottom?.x)){
						if(wallLine[0].a.y > wallLine[0].b.y){
							x1 = (wallLine[0].a.x);
							y1 = (wallLine[0].a.y);
						}
						else{
							x1 = (wallLine[0].b.x);
							y1 = (wallLine[0].b.y);
						}
						x2 = bottom.x;
						y2 = bottom.y;
						let data = ['line',
						 'wall',
						 wallColor,
						 x1,
						 y1,
						 x2,
						 y2,
						 wallWidth,
						 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
						 wallHidden, 
						 wallBottom, 
						 wallTop
						 ];	
						window.DRAWINGS.push(data);	
						undoArray.push([...data]);				
					}
				}
					
			}		
		}




		if(intersectingWalls.length>0 && window.DRAWFUNCTION == 'wall-door-convert'){
			
			let x1;
			let x2;
			let y1;
			let y2;


			for(let i = 0; i < intersectingWalls.length; i++){

				let bottom = intersectingWalls[i].bottom;
				let top = intersectingWalls[i].top;
				let left = intersectingWalls[i].left;
				let right = intersectingWalls[i].right ;

				if(bottom != false && !Array.isArray(bottom?.x)){
					if(x1 == undefined){
						x1 = bottom.x;
						y1 = bottom.y;
					}
					else{
						x2 = bottom.x;
						y2 = bottom.y;
					}
					
				}
				if(left != false && !Array.isArray(right?.y)){
					if(x1 == undefined){
						x1 = left.x;
						y1 = left.y;
					}
					else{
						x2 = left.x;
						y2 = left.y;
					}
				}
				if(right != false && !Array.isArray(left?.y)){
					if(x1 == undefined){
						x1 = right.x;
						y1 = right.y;
					}
					else{
						x2 = right.x;
						y2 = right.y;
					}
				}
				if(top != false && !Array.isArray(top?.x)){	
					if(x1 == undefined){
						x1 = top.x;
						y1 = top.y;
					}
					else{
						x2 = top.x;
						y2 = top.y;	
					}																
				}				
			}
			
			if(x1 != undefined && x2 != undefined && y1 != undefined && y2 != undefined){
				let data = ['line',
				 'wall',
				 window.DRAWCOLOR,
				 x1,
				 y1,
				 x2,
				 y2,
				 12,
				 window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				 hidden,
				 window.wallBottom, 
				 window.wallTop
				 ];	
				window.DRAWINGS.push(data);
				undoArray.push([...data]);
			}					
		}
 		pushWallUndo({
			undo: [...undoArray],
			redo: [...redoArray]
		});

		redraw_light_walls({wallsChanged: true});
       	redraw_drawn_light(); // could limit this to point line of sight tool drawings
		redraw_drawings(); // could limit this to point line of sight tool drawings
		redraw_fog(); // could limit this to point line of sight tool drawings
		redraw_elev(); // could limit this to point line of sight tool drawings
        redraw_light();
		sync_drawings({wallsChanged: true});
	}
	else if(window.DRAWFUNCTION === "wall-edit"){
		if(window.DraggingWallPoints == undefined || window.DraggingWallPoints == false){
			let walls = window.DRAWINGS.filter(d => (d[1] == "wall" && d[0].includes("line")));
			let rectLine = {
				rx: window.BEGIN_MOUSEX,
				ry: window.BEGIN_MOUSEY,		
				rw: width,
				rh: height
			};
			let intersectingWalls = [];
			let wallLine = [];
			let eraserToRight  = rectLine.rw > 0;
			let eraserToBottom = rectLine.rh > 0;
			if(!eraserToRight){
				rectLine.rx = rectLine.rx + rectLine.rw;
				rectLine.rw = Math.abs(rectLine.rw);
			}
			if(!eraserToBottom){
				rectLine.ry = rectLine.ry + rectLine.rh;
				rectLine.rh = Math.abs(rectLine.rh);
			}
			if(!window.shiftHeld)
				window.selectedWalls = [];	
			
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

				
				const pt1Inside = (rectLine.rx <= pt1.x) && (rectLine.rx+rectLine.rw >= pt1.x) && (rectLine.ry <= pt1.y) && (rectLine.ry+rectLine.rh >= pt1.y); 
				const pt2Inside = (rectLine.rx <= pt2.x) && (rectLine.rx+rectLine.rw >= pt2.x) && (rectLine.ry <= pt2.y) && (rectLine.ry+rectLine.rh >= pt2.y);
				
				pt1 = pt1Inside ? pt1 : undefined;
				pt2 = pt2Inside ? pt2 : undefined;

				if(pt1Inside || pt2Inside){
					const [x1,y1,x2,y2] = [walls[i][3], walls[i][4], walls[i][5], walls[i][6]];
					const doorTokenId = `${x1}${y1}${x2}${y2}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','');
					const drawIndex = window.DRAWINGS.findIndex(d => JSON.stringify(d)==JSON.stringify(walls[i]));
					if(window.shiftHeld){
						const currentWall = window.selectedWalls.find(d => d.drawIndex == drawIndex);
					    if(currentWall){
					    	if(pt1 != undefined)
					    		currentWall.pt1 = pt1;
					    	if(pt2 != undefined)
					    		currentWall.pt2 = pt2;
					    }
					    else{
					    	window.selectedWalls.push({pt1: pt1, pt2: pt2, wall: [...walls[i]], tokenId: doorTokenId, drawIndex: drawIndex})
					    }

					}		
					else{
						window.selectedWalls.push({pt1: pt1, pt2: pt2, wall: [...walls[i]], tokenId: doorTokenId, drawIndex: drawIndex})
					}
				}
	    	}


		}
		else{
			const undoArray = [], redoArray = [];
			const originalSelected = JSON.parse(JSON.stringify(window.selectedWalls));
			for(let i=0; i<window.selectedWalls.length; i++){
				const wall = window.selectedWalls[i];
				const index = wall.drawIndex;
				const pt1 = wall.pt1;
				const pt2 = wall.pt2;
				const tokenId = wall.tokenId;
				const adjustedScale = window.DRAWINGS[index][8]/window.CURRENT_SCENE_DATA.scale_factor/window.CURRENT_SCENE_DATA.conversion;					
				const [x1, y1, x2, y2] = [window.DRAWINGS[index][3]/adjustedScale, window.DRAWINGS[index][4]/adjustedScale, window.DRAWINGS[index][5]/adjustedScale, window.DRAWINGS[index][6]/adjustedScale]
				
				redoArray.push([...wall.wall]);	
			
				if(pt1 != undefined){
					wall.pt1 = {'x':x1, 'y':y1};
				}
				if(pt2 != undefined){
					wall.pt2 = {'x':x2, 'y':y2}
				}
						
				if(window.rescalingWalls !== true && window.TOKEN_OBJECTS[tokenId] !== undefined){
					const newOptions = $.extend(true, [], window.TOKEN_OBJECTS[tokenId].options);
					const newId = `${x1*adjustedScale}${y1*adjustedScale}${x2*adjustedScale}${y2*adjustedScale}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','');
	
	
					const midX = Math.floor((x1+x2)*adjustedScale/2);
					const midY = Math.floor((y1+y2)*adjustedScale/2);
					let options = {
						...newOptions,
						left: `${parseFloat(midX) - 25}px`,
						top: `${parseFloat(midY) - 25}px`,
						id: newId
					};
					create_update_token(options, noScale=true)
					window.TOKEN_OBJECTS[tokenId].delete();
					window.selectedWalls[i].tokenId = newId;
				}
				else if(window.TOKEN_OBJECTS[tokenId] !== undefined){
					window.TOKEN_OBJECTS[tokenId].options.scaleCreated = window.DRAWINGS[index][8];
					window.TOKEN_OBJECTS[tokenId].sync();		

					window.selectedWalls[i].pt1 = {'x':x1*adjustedScale, 'y':y1*adjustedScale};
					window.selectedWalls[i].pt2 = {'x':x2*adjustedScale, 'y':y2*adjustedScale}
				}
				undoArray.push([...window.DRAWINGS[index]])
				window.selectedWalls[i].wall = [...window.DRAWINGS[index]];	
			}	
			pushWallUndo({undo: [...undoArray], redo:[...redoArray], selectedWalls: originalSelected});
		}

      	redraw_light_walls({wallsChanged: true});
        redraw_drawn_light(); // could limit this to point line of sight tool drawings
		redraw_drawings(); // could limit this to point line of sight tool drawings
		redraw_fog(); // could limit this to point line of sight tool drawings
		redraw_elev(); // could limit this to point line of sight tool drawings
        redraw_light(true);
		sync_drawings({wallsChanged: true});
		window.MB.sendMessage("custom/myVTT/forceRedrawLight");
		window.wallsBeingDragged = [];
	
	}
	else if (window.DRAWFUNCTION === "draw_text"){
		data[0] = "text";
		const textWidth = mousePosition.clientX - window.BEGIN_MOUSEX
		const textHeight = mousePosition.clientY - window.BEGIN_MOUSEY
		data[5] = textWidth
		data[6] = textHeight
		add_text_drawing_input(data);
	}
	else if (window.DRAWFUNCTION == "hide" || window.DRAWFUNCTION == "reveal"){
		finalise_drawing_fog(mouseX, mouseY, width, height)
	}

	else if (window.DRAWFUNCTION == "select") {
		// FIND TOKENS INSIDE THE AREA
		const fullyInside = (window.BEGIN_MOUSEY > mouseY);
		const y0 = Math.min(window.BEGIN_MOUSEY, mouseY);
		const y1 = Math.max(window.BEGIN_MOUSEY, mouseY);
		const x0 = Math.min(window.BEGIN_MOUSEX, mouseX);
		const x1 = Math.max(window.BEGIN_MOUSEX, mouseX);
		for (let id in window.TOKEN_OBJECTS) {
			const curr = window.TOKEN_OBJECTS[id];
			if(!curr.isSelectable()) continue;
			const tokenImageRect = $("#tokens>div[data-id='" + id + "'] .token-image")?.[0]?.getBoundingClientRect();
			if(!tokenImageRect) {
				console.log("ERROR IMAGE BOUNDING RECT FOR", id, curr);
				continue;
			}
			const CX = ((parseInt(tokenImageRect.left) + parseInt(tokenImageRect.right))/2 + window.scrollX - window.VTTMargin) / window.ZOOM;			
			const CY = ((parseInt(tokenImageRect.top) + parseInt(tokenImageRect.bottom))/2 + window.scrollY - window.VTTMargin) / window.ZOOM;
			const isCircle = curr.options.tokenStyleSelect == 'circle'
			const size = curr.options.size * ((isCircle || curr.options.tokenStyleSelect == 'square' || $("#tokens>div[data-id='" + id + "']").hasClass("isAoe")) ? (curr.options.imageSize || 1) : 1);
			const R = (isCircle ? 0 : curr.options.rotation) || 0;
			curr.selected = (shiftHeld && curr.selected == true) || (fullyInside ? isRotatedSquareInsideRect : intersectsRotatedSquare) (
				{x:x0, y:y0, width:x1-x0, height: y1-y0}, CX, CY, size, R);
		}
		$("#capture_mouse").css('z-index', '25');
		$("#dragbox").css('z-index', '');
		draw_selected_token_bounding_box();
	}
	else if (window.DRAWFUNCTION == "measure") {
		WaypointManager.fadeoutMeasuring(window.PLAYER_ID)
	}
	window.BRUSHPOINTS = null;
	window.temp_context.restore();
}

function drawing_contextmenu(e) {
	const mousePosition = {
		clientX: (e.touches) ? e.touches[0].clientX : e.clientX,
		pageX: (e.touches) ? e.touches[0].pageX : e.pageX,
		clientY: (e.touches) ? e.touches[0].clientY : e.clientY,
		pageY: (e.touches) ? e.touches[0].pageY : e.pageY
	}
	if (window.DRAWSHAPE === "polygon") {
		window.BEGIN_MOUSEX.pop();
		window.BEGIN_MOUSEY.pop();
		if(window.BEGIN_MOUSEX.length > 0){
			let canvas = document.getElementById("temp_overlay");
			let ctx = canvas.getContext("2d");
			clear_temp_canvas();
			drawPolygon(
				ctx,
				joinPointsArray(
					window.BEGIN_MOUSEX,
					window.BEGIN_MOUSEY
				),
				window.DRAWCOLOR,
				window.DRAWTYPE === "fill" || window.DRAWTYPE === "light",
				1,
				Math.round(((mousePosition.pageX - window.VTTMargin) * (1.0 / window.ZOOM))),
				Math.round(((mousePosition.pageY - window.VTTMargin) * (1.0 / window.ZOOM)))
			);
		}
		else{
			// cancel polygon if on last point
			clear_temp_canvas();
			if (window.DRAWFUNCTION === 'token-wall-polygon' && (window.drawingTokenPolygonOption ?? 'tokenWallPoly') === 'tokenWallPoly') {
				delete window.drawingTokenWallTokenId;
				delete window.drawTokenWallPolygon;
				delete window.drawingTokenPolygonOption;
				window.MOUSEDOWN = false;
				window.BEGIN_MOUSEX = [];
				window.BEGIN_MOUSEY = [];
				clearTokenWallPreview();
				if (e.data) {
					const drawData = get_draw_data(e.data.clicked, e.data.menu);
					window.DRAWSHAPE = drawData.shape;
					window.DRAWFUNCTION = drawData.function;
					$("#capture_mouse").css("z-index", drawData.function === 'select' ? '25' : '50');
				}
			}
		}
	}	
	else if (window.DRAWSHAPE === "3pointRect") {
		window.BEGIN_MOUSEX.pop();
		window.BEGIN_MOUSEY.pop();
		if(window.BEGIN_MOUSEX.length > 0){
			let canvas = document.getElementById("temp_overlay");
			let ctx = canvas.getContext("2d");
			clear_temp_canvas();
			draw3PointRect(
				ctx,
				joinPointsArray(
					window.BEGIN_MOUSEX,
					window.BEGIN_MOUSEY
				),
				window.DRAWCOLOR,
				window.DRAWTYPE === "fill" || window.DRAWTYPE === "light",
				1,
				Math.round(((mousePosition.pageX - window.VTTMargin) * (1.0 / window.ZOOM))),
				Math.round(((mousePosition.pageY - window.VTTMargin) * (1.0 / window.ZOOM)))
			);
		}
		else{
			// cancel polygon if on last point
			clear_temp_canvas();
		}
	}
	else if (window.DRAWSHAPE === "3pointRound") {
		window.BEGIN_MOUSEX.pop();
		window.BEGIN_MOUSEY.pop();
		if(window.BEGIN_MOUSEX.length > 0){
			let canvas = document.getElementById("temp_overlay");
			let ctx = canvas.getContext("2d");
			clear_temp_canvas();
			draw3PointRound(
				ctx,
				joinPointsArray(
					window.BEGIN_MOUSEX,
					window.BEGIN_MOUSEY
				),
				window.DRAWCOLOR,
				window.LINEWIDTH,
				Math.round(((mousePosition.pageX - window.VTTMargin) * (1.0 / window.ZOOM))),
				Math.round(((mousePosition.pageY - window.VTTMargin) * (1.0 / window.ZOOM)))
			);
		}
		else{
			// cancel polygon if on last point
			clear_temp_canvas();
		}
	}
	else if((window.DRAWFUNCTION == "draw") || (window.DRAWFUNCTION == "elev") || (window.DRAWFUNCTION == "reveal") || (window.DRAWFUNCTION == "hide"))
	{
		// cancel shape
		window.MOUSEDOWN = false;
	
		if (window.DRAWSHAPE !== "paint-bucket")
			clear_temp_canvas();
	}
}

/**
 * maps "hide" or "reveal" to a bool to be stored in window.REVEALED
 * @returns 1 | 0
 */
 function fog_type_to_int(){
	return window.DRAWFUNCTION === "hide" ? 1 : 0
}

/**
 * sets window.REVEALED with arcs/rects for fog before redrawing them and syncing
 * @param {Number} mouseX end position of mouse
 * @param {Number} mouseY end position of mouse
 * @param {Number} width width of fog
 * @param {Number} height height of fog
 */
function finalise_drawing_fog(mouseX, mouseY, width, height) {
	if (window.DRAWSHAPE == "arc") {
		const centerX = window.BEGIN_MOUSEX;
		const centerY = window.BEGIN_MOUSEY;
		const radius = Math.round(Math.sqrt(Math.pow(centerX - mouseX, 2) + Math.pow(centerY - mouseY, 2)));
		data = [centerX, centerY, radius, 0, 1, fog_type_to_int(), window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion];
		window.REVEALED.push(data);
		sync_fog();
		redraw_fog();
	} else if (window.DRAWSHAPE == "rect") {
		data = [window.BEGIN_MOUSEX, window.BEGIN_MOUSEY, width, height, 0, fog_type_to_int(), window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion];
		window.REVEALED.push(data);
		sync_fog();
		redraw_fog();
	}
	else if(window.DRAWSHAPE == "paint-bucket"){
		data = [mouseX, mouseY, null, null, 4, fog_type_to_int(), window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion]
		window.REVEALED.push(data);
		sync_fog();
		redraw_fog();
	}
	else if(window.DRAWSHAPE == 'brush'){
			window.BRUSHPOINTS.push({x:mouseX, y:mouseY});
			window.BRUSHPOINTS.push({x:mouseX+1, y:mouseY+1});
			window.BRUSHPOINTS.push({x:mouseX-1, y:mouseY-1});
			data = [
				window.BRUSHPOINTS,
				window.LINEWIDTH,
				null,
				null,
				6,
				fog_type_to_int(), 
				window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion
			];
			window.REVEALED.push(data);
			sync_fog();
			redraw_fog();
	}
	else if(window.DRAWSHAPE == 'grid-brush'){
		data = [
			window.BRUSHPOINTS,
			window.LINEWIDTH,
			null,
			null,
			7,
			fog_type_to_int(), 
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion
		];
		window.REVEALED.push(data);
		sync_fog();
		redraw_fog();
	}
}



/**
 * Hides all open menus from the top buttons and deselects all the buttons
 */
function deselect_all_top_buttons(buttonSelectedClasses) {
	topButtonIDs = ["select-button", "ruler_button", "fog_button", "draw_button", "aoe_button", "text_button", "wall_button", "vision_button", "elev_button"]
	$(".top_menu").removeClass("visible")
	topButtonIDs.forEach(function(id) {
		$(`#${id}`).removeClass(buttonSelectedClasses)
	})
}

/**
 * Gets the relevant draw information from the button and menu provided
 *
 * @param {$} button the selected button when the user clicks on the canvas
 * @param {$} menuSelector the open menu if it exists
 * @returns {Object} draw data, containing at least "shape" and "function", optionally "frommenu"
 * as well as any other selected buttons/required options, such as color/line width, or font family/fontsize
 */
function get_draw_data(button, menu){
	if(window.WIZARDING){
		return {
			shape:'rect',
			function:'select'
		}
	}
	if (!$(button).hasClass("menu-option") && !$(button).hasClass("menu-button")){
		console.groupEnd()
		return {
			shape:$(button).attr("data-shape"),
			function:$(button).attr("data-function")
		}
	}
	// find all active buttons within this menu
	// and any required value
	else{
		const requiredValuesInMenu = $(menu).find('[data-required]')
		const selectedInMenu = $(menu).find(".ddbc-tab-options__header-heading--is-active")
		const selectedShape = $(menu).find(".ddbc-tab-options__header-heading--is-active[data-shape]").attr("data-shape")
		const selectedFunction = $(menu).find(".ddbc-tab-options__header-heading--is-active[data-function]").attr("data-function")
		const selectedType = $(menu).find(".ddbc-tab-options__header-heading--is-active[data-type]")?.attr("data-type");

		const requiredOptions = $(requiredValuesInMenu).map(function() {
			const key = $(this).attr("id")
			const value = $(this).val()
			return details = {
				[key]: value
			}
		})
		const selectedOptions = $(selectedInMenu).map(function() {
			const key = $(this).attr("data-key")
			const value = $(this).attr("data-value")
			return details = {
				[key]: value
			}
		})
		const options = Object.assign({}, ...requiredOptions, ...selectedOptions);

		console.groupEnd()
		return{
			shape:selectedShape,
			function:selectedFunction,
			from:menu.attr("id"),
			type: selectedType,
			...options
		}
	}
}


/**
 * The main event handler for all drawing buttons (select/measure/fog/draw/text)
 * Allows unified controller for selecting buttons/menus/menu options
 * Uses data attr's on the menu's to select correct information such as
 * data-toggle - a button can be toggled on or off
 * data-required - the data of this element is always extracted in get_draw_data
 * data-unique-with - only one of these can be selected at a time, mostly used with the draw shape
 * data-shape - the shape of the drawing
 * data-function - the drawing function, draw/erase/text-erase/measure/select/hide/reveal
 */
function handle_drawing_button_click() {
	stop_drawing();
	$(".drawWidthSlider").on("input change blur", function() {
		window.LINEWIDTH = parseInt($(this).val());
	});
	$(".drawHardnessSlider").on("input change blur", function () {
		window.LINEBLUR = parseInt($(this).val());
	});
	$(".drawbutton").click(function(e) {
		const buttonSelectedClasses = "button-enabled ddbc-tab-options__header-heading--is-active"
		const clicked = this;
		let menu
		// FIND THE MENU
		// button has a menu
		window.WaypointManager?.clearWaypoints();
		if ($(clicked).hasClass("menu-button")){
			menu = clicked.id.replace("button", "menu" )
			menu = "#" + menu
		}
		// button is in a menu
		else if($(clicked).hasClass("menu-option")){
			menu = $(clicked).closest("[id*='menu']")
		}

		// HANDLE SELECTING OF BUTTONS
		// button is a selected button, hide it's menu
		if ($(clicked).hasClass(buttonSelectedClasses)){
			if(!$(clicked).attr("data-toggle")){
				$(menu).toggleClass("visible")
			}
			// toggle the button off...
			if($(clicked).hasClass("menu-option")){
				// but only toggled on or off if they're not a unique-with which must always have
				// 1 option selected
				if(!$(clicked).attr("data-unique-with")){
					$(clicked).removeClass(`${buttonSelectedClasses}`)
				}
			}
		}else{
			// unselect any matching unique-with buttons
			if($(clicked).hasClass("menu-option")){
				const uniqueWith = $(clicked).attr("data-unique-with")
				menu.find(`[data-unique-with=${uniqueWith}]`).removeClass(`${buttonSelectedClasses}` )
			}else{
				// clicked on an unselected non menu-option so must be either
				// select/ruler/fog/draw/aoe/text
				deselect_all_top_buttons(buttonSelectedClasses)
			}
			// button isn't selected, so select it and open
			$(clicked).addClass(buttonSelectedClasses)
			$(menu).addClass("visible")
		}

		stop_drawing();
		if(window.CURRENT_SCENE_DATA != undefined){
			if($('#show_walls').hasClass('button-enabled') || $(clicked).is("#wall_button") || $("#wall_button").hasClass('ddbc-tab-options__header-heading--is-active')  || $('.top_menu.visible [data-shape="paint-bucket"]').hasClass('button-enabled')){
				redraw_light_walls(); 
				$('.hiddenDoor').css('display', 'block');
				$(`[id*='wallHeight']`).css('display', 'block');
			}
			else{
				$(`[id*='wallHeight']`).css('display', 'none');
				$('#walls_layer').css('display', 'none');		
				$('.hiddenDoor').css('display', '');	
			}

			if($(clicked).is("#elev_button") || $("#elev_button").hasClass('ddbc-tab-options__header-heading--is-active') || $('#show_elev').hasClass('button-enabled')){
				redraw_elev(true);
			}	
			else{
				$('#elev_overlay').css('display', 'none');
				close_elev_legend();
			}
			
		}
		let target =  $("#temp_overlay, #black_layer, #capture_mouse")

		data = {
			clicked:$(clicked),
			menu:$(menu)
		}
		// allow all drawing to be done above the tokens
		if ($(clicked).is("#select-button")){
			$("#capture_mouse").css({
				"z-index": "25",
				'touch-action' : ''
			})
		}
		else{
			$("#capture_mouse").css({
				"z-index": "50",
				'touch-action' : 'none'
			})
		}
		if (($(clicked).is("#text_button") ||$(clicked).is("#text_select")) && $("#text_select").hasClass('ddbc-tab-options__header-heading--is-active')){
			$("#text_div").css("z-index", "51")
		}
		else{
			$("#text_div").css("z-index", "20")
		}
		if ($("#vision_button").hasClass('ddbc-tab-options__header-heading--is-active')){
			$("#temp_overlay").css("mix-blend-mode", "soft-light")
		}
		else{
			$("#temp_overlay").css("mix-blend-mode", "")
		}
		const drawData = get_draw_data(data.clicked,  data.menu)

		window.LINEWIDTH = drawData.draw_line_width
		window.LINEBLUR = drawData.draw_line_hardness
		window.DRAWTYPE = (drawData.from == 'vision_menu') ? 'light' : drawData.fill
		window.DRAWCOLOR = drawData.background_color
		window.DRAWLOCATION = drawData.location
		window.DRAWSHAPE = window.drawAudioPolygon || window.drawTokenWallPolygon ? 'polygon' : drawData.shape;
		window.DRAWFUNCTION = window.drawAudioPolygon ? 'audio-polygon' : window.drawTokenWallPolygon ? 'token-wall-polygon' : drawData.function;

		target.on('mousedown touchstart', data, drawing_mousedown);
		target.on('mouseup touchend',  data, drawing_mouseup);
		target.on('mousemove touchmove', data, drawing_mousemove);
		target.on('contextmenu', data, drawing_contextmenu);
		target.on('dblclick', data, drawing_dblclick);
		
	})
	$("#door_types").click(function(){
		if(!$(`#draw_door`).hasClass('button-enabled') && !$(`#draw_door_convert`).hasClass('button-enabled') && !$(`#draw_door_erase`).hasClass('button-enabled')  && !$(`#draw_door_hidden`).hasClass('button-enabled')){
			$('#wall_menu .ddbc-tab-options__header-heading--is-active:not(#show_walls)').toggleClass(['button-enabled','ddbc-tab-options__header-heading--is-active'], false);
			$(`#draw_door_erase`).toggleClass(['button-enabled','ddbc-tab-options__header-heading--is-active'], true)
		}
	})
	// during initialisation of VTT default to the select button
	$('#select-button').click();

}

function drawCircle(ctx, centerX, centerY, radius, style, fill=true, lineWidth = 6)
{
	radius = Math.max(0, radius)
	ctx.beginPath();
	ctx.arc(centerX/window.CURRENT_SCENE_DATA.scale_factor, centerY/window.CURRENT_SCENE_DATA.scale_factor, radius/window.CURRENT_SCENE_DATA.scale_factor, 0, 2 * Math.PI, false);
	if(fill){
		ctx.fillStyle = style;
		ctx.fill();
	}
	else{
		ctx.strokeStyle = style;
		ctx.lineWidth = lineWidth;
		ctx.stroke();
	}

}


function drawHexagon(ctx, x, y) {
	const hpps = window.CURRENT_SCENE_DATA.gridType == 2 ? window.CURRENT_SCENE_DATA.vpps : window.CURRENT_SCENE_DATA.hpps;

	const hexSize = hpps / 1.5 / window.CURRENT_SCENE_DATA.scale_factor || window.CURRENT_SCENE_DATA.hpps / 1.5 / window.CURRENT_SCENE_DATA.scale_factor;

	if (window.CURRENT_SCENE_DATA.gridType == 3) {
		ctx.beginPath();
		ctx.moveTo(x + hexSize, y);
		for (let i = 1; i <= 6; i++) {
			let angle = i * Math.PI / 3;
			let dx = hexSize * Math.cos(angle);
			let dy = hexSize * Math.sin(angle);
			ctx.lineTo(x + dx, y + dy);
		}
		ctx.closePath();
		ctx.fill();
	}
	else {
		ctx.beginPath();
		ctx.moveTo(x, y + hexSize);
		for (let i = 1; i <= 6; i++) {
			let angle = i * Math.PI / 3;
			let dx = hexSize * Math.sin(angle);
			let dy = hexSize * Math.cos(angle);
			ctx.lineTo(x + dx, y + dy);
		}
		ctx.closePath();
		ctx.fill();
	}
}

		 

function drawRect(ctx, startx, starty, width, height, style, fill=true, lineWidth = 6, addStrokeToFill = false, addDottedStrokeToBorder)
{
	const scale = window.CURRENT_SCENE_DATA.scale_factor;
	ctx.beginPath();
	ctx.lineWidth = lineWidth;
	ctx.strokeStyle = style;
	ctx.fillStyle = style;
	ctx.rect(startx/scale, starty/scale, width/scale, height/scale);
	if(fill) {
		ctx.fill()
		if(addStrokeToFill){
			ctx.stroke();
		}
	} else {
		ctx.stroke();		
		if(addDottedStrokeToBorder){
			ctx.setLineDash([2*lineWidth, 2*lineWidth])
			ctx.strokeStyle = `rgba(0,0,0,1)`;
			ctx.stroke();
			ctx.setLineDash([]);
		}
	}

}

function drawCone(ctx, startx, starty, endx, endy, style, fill=true, lineWidth = 6, addStrokeToFill = false)
{
	let L = Math.sqrt(Math.pow(endx - startx, 2) + Math.pow(endy - starty, 2));
	let T = Math.sqrt(Math.pow(L, 2) + Math.pow(L / 2, 2));
	let res = circle_intersection(startx, starty, T, endx, endy, L / 2);
	ctx.beginPath();
	ctx.moveTo(startx/window.CURRENT_SCENE_DATA.scale_factor, starty/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.lineTo(res[0]/window.CURRENT_SCENE_DATA.scale_factor, res[2]/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.lineTo(res[1]/window.CURRENT_SCENE_DATA.scale_factor, res[3]/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.closePath();
	if(fill){
		ctx.fillStyle = style;
		ctx.fill();
		if(addStrokeToFill){
			ctx.lineWidth = lineWidth;
			ctx.strokeStyle = style;
			ctx.stroke();
		}
	}
	else{
		ctx.lineWidth = lineWidth;
		ctx.strokeStyle = style;
		ctx.stroke();
	}

}

function drawLine(ctx, startx, starty, endx, endy, style, lineWidth = 6, scale=window.CURRENT_SCENE_DATA.scale_factor, addStroke = false)
{
	ctx.beginPath();
	ctx.strokeStyle = style;
	ctx.lineWidth = lineWidth;

	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor);	

	ctx.moveTo(startx/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, starty/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.lineTo(endx/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, endy/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.stroke();

	if(addStroke == true){
		ctx.setLineDash([2*lineWidth, 2*lineWidth])
		ctx.strokeStyle = `rgba(0,0,0,0.4)`;
		ctx.moveTo(startx/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, starty/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		ctx.lineTo(endx/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, endy/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		ctx.stroke();
		ctx.setLineDash([]);
	}
}

function drawBrushstroke(ctx, points, style, lineWidth=6, scale=window.CURRENT_SCENE_DATA.scale_factor)
{
	// Copyright (c) 2021 by Limping Ninja (https://codepen.io/LimpingNinja/pen/qBmpvqj)
    // Fork of an original work  (https://codepen.io/kangax/pen/pxfCn
	let p1 = points[0];
	let p2 = points[1];
	ctx.save();


	ctx.strokeStyle = style;
	ctx.lineWidth = lineWidth;
	ctx.beginPath();

	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor)	

	ctx.moveTo(p1.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, p1.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);

	for (let i = 1, len = points.length; i < len; i++) {
		let midPoint = midPointBtw(p1, p2);	
		ctx.quadraticCurveTo(p1.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, p1.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, midPoint.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, midPoint.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		p1 = points[i];
		p2 = points[i+1];
	}	
	// Draw last line as a straight line
	ctx.lineTo(p1.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, p1.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.stroke();

	ctx.restore();
	
}

function drawBrushArrow(ctx, points, style, lineWidth=6, scale=window.CURRENT_SCENE_DATA.scale_factor, fill = [])
{
	// Copyright (c) 2021 by Limping Ninja (https://codepen.io/LimpingNinja/pen/qBmpvqj)
    // Fork of an original work  (https://codepen.io/kangax/pen/pxfCn

	let p1 = points[0];
	let p2 = points[1];


	ctx.strokeStyle = style;
	ctx.lineWidth = lineWidth;
	ctx.beginPath();
	if(fill == 'dot'){
		ctx.setLineDash([lineWidth, 3*lineWidth])
	}
	else if(fill == 'dash'){
		ctx.setLineDash([5*lineWidth, 5*lineWidth])
	}
		

	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor)	

	ctx.moveTo(p1.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, p1.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);

	for (let i = 1, len = points.length; i < len; i++) {
	// we pick the point between pi+1 & pi+2 as the
	// end point and p1 as our control point
	let midPoint = midPointBtw(p1, p2);
	ctx.quadraticCurveTo(p1.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, p1.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, midPoint.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, midPoint.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	p1 = points[i];
	p2 = points[i+1];
	}

	ctx.lineTo(p1.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, p1.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.stroke();

	
	if(points.length <= 4)
		return;
	let toy = points[points.length-1].y;
	let tox = points[points.length-1].x;
	let fromy = points[points.length-4].y;
	let fromx = points[points.length-4].x;

	let angle = Math.atan2(toy - fromy, tox - fromx);




	// calculate the points.
	let arrowPoints = [
	    {
	        x: tox, 
	        y: toy
		}, 
	   	{
		    x: tox - (2)*window.CURRENT_SCENE_DATA.scale_factor*adjustScale * Math.cos(angle) - 3*window.CURRENT_SCENE_DATA.scale_factor*adjustScale*Math.cos(angle - Math.PI/2),
		    y: toy - (2)*window.CURRENT_SCENE_DATA.scale_factor*adjustScale * Math.sin(angle) - 3*window.CURRENT_SCENE_DATA.scale_factor*adjustScale*Math.sin(angle - Math.PI/2)
		},{
		    x: tox + 6*window.CURRENT_SCENE_DATA.scale_factor*adjustScale*Math.cos(angle),  // tip
		    y: toy + 6*window.CURRENT_SCENE_DATA.scale_factor*adjustScale*Math.sin(angle)
		}, {
		    x: tox - (2)*window.CURRENT_SCENE_DATA.scale_factor*adjustScale * Math.cos(angle) - 3*window.CURRENT_SCENE_DATA.scale_factor*adjustScale*Math.cos(angle + Math.PI/2),
		    y: toy - (2)*window.CURRENT_SCENE_DATA.scale_factor*adjustScale * Math.sin(angle) - 3*window.CURRENT_SCENE_DATA.scale_factor*adjustScale*Math.sin(angle + Math.PI/2)
		}
	];
	ctx.setLineDash([])
	drawPolygon(ctx, arrowPoints, style, false, Math.max(lineWidth, 1), undefined, undefined, scale);
}

function insetPolygonVertices(points, insetAmount) {
    if (points.length < 3) return points;
    
    const insetPoints = [];
    
    for (let i = 0; i < points.length; i++) {
        const prev = points[(i - 1 + points.length) % points.length];
        const curr = points[i];
        const next = points[(i + 1) % points.length];
        
        const prevDir = { x: curr.x - prev.x, y: curr.y - prev.y };
        const nextDir = { x: next.x - curr.x, y: next.y - curr.y };
        
        const prevLen = Math.sqrt(prevDir.x * prevDir.x + prevDir.y * prevDir.y);
        const nextLen = Math.sqrt(nextDir.x * nextDir.x + nextDir.y * nextDir.y);
        
        if (prevLen === 0 || nextLen === 0) {
            insetPoints.push(curr);
            continue;
        }
        
        prevDir.x /= prevLen;
        prevDir.y /= prevLen;
        nextDir.x /= nextLen;
        nextDir.y /= nextLen;
        
        const perpPrev = { x: prevDir.y, y: -prevDir.x };
        const perpNext = { x: nextDir.y, y: -nextDir.x };
        
        const bisector = { x: perpPrev.x + perpNext.x, y: perpPrev.y + perpNext.y };
        const bisectorLen = Math.sqrt(bisector.x * bisector.x + bisector.y * bisector.y);
        
        if (bisectorLen > 0.01) {
            bisector.x /= bisectorLen;
            bisector.y /= bisectorLen;
            insetPoints.push({
                x: curr.x - bisector.x * insetAmount,
                y: curr.y - bisector.y * insetAmount
            });
        }
    }
    
    return insetPoints;
}
function drawPolygon (
	ctx,
	points,
	style = 'rgba(255,0,0,0.6)',
	fill = true,
	lineWidth,
	mouseX = null,
	mouseY = null,
	scale = window.CURRENT_SCENE_DATA.scale_factor,
	replacefog = false,
	islight = false
) {
	ctx.save();
	ctx.imageSmoothingEnabled = false;

	ctx.beginPath();
	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor)	
	
	ctx.moveTo(points[0].x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, points[0].y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.lineWidth = lineWidth;
		
	for(let vertice of points) {
		ctx.lineTo(vertice.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, vertice.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	}

	if (mouseX !== null && mouseY !== null) {
		ctx.lineTo(mouseX/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, mouseY/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	}
	ctx.closePath();
	if(fill && islight && replacefog){
		ctx.fillStyle = 'rgba(255,255,255,1)';
		ctx.fill();
	}	
	else{
		// draw a line between first 2 points
		if (points.length < 2){
			ctx.strokeStyle = style;
			ctx.stroke();
		}
		// any more we use the filltype to decide how the polygon is drawn
		else if(fill){
			ctx.fillStyle = style;
			ctx.fill();
			if(!islight){	
				if(replacefog && window.DM)
				{	
					ctx.strokeStyle = 'rgba(0,0,0,0.1)';
					ctx.stroke();
				}
				else if(replacefog){
					ctx.strokeStyle = 'rgba(0,0,0,1)';
					ctx.stroke();
				}
			}
		}
		else{
			ctx.strokeStyle = style;
			ctx.stroke();
		}
	}

	ctx.restore();
}

//just returns points if ctx==null
function draw3PointRound(ctx, points, style, lineWidth,
			 mouseX = null, mouseY = null,
			 scale = window.CURRENT_SCENE_DATA.scale_factor
			) {
	const ret = [];
	const pts = (mouseX !== null && mouseY !== null) ? [...points, {x: mouseX, y: mouseY}] : points
	if(pts.length < 2) return ret;
	const pt1 = {x:(pts[1].x + pts[0].x)/2, y:(pts[1].y + pts[0].y)/2}
	const radius = Math.sqrt(Math.pow(pts[0].x - pts[1].x, 2) + Math.pow(pts[0].y - pts[1].y, 2))/2;
	const startAngle = Math.atan2(pts[0].y - pt1.y, pts[0].x - pt1.x);
	let endAngle = pts.length < 3 ? (startAngle - 2 * Math.PI) : Math.atan2(pts[2].y - pt1.y, pts[2].x - pt1.x);
	while(endAngle <= startAngle) {
		endAngle += 2 * Math.PI;
	}
	//snap to full "circle" if near
	if(endAngle - startAngle < 0.35) endAngle = startAngle + 2*Math.PI; 
	if(ctx) {
		ctx.save();	
		ctx.strokeStyle = style;
		ctx.lineWidth = lineWidth;		
		ctx.beginPath();
	}
	//todo: different/better heuristic for how many segments?
	const density = Math.min(Math.ceil(radius / window.CURRENT_SCENE_DATA.hpps) * 2 + 3, 16);
	const segments = Math.min(density, Math.ceil(density * ((endAngle - startAngle) / (2 * Math.PI))));
	for (let i = 0; i <= segments; i++) {
		const currentAngle = startAngle + (endAngle - startAngle) * (i / segments);
		const x = (pt1.x + radius * Math.cos(currentAngle));
		const y = (pt1.y + radius * Math.sin(currentAngle));
		if(ctx) {
			ctx[ i === 0 ? "moveTo" : "lineTo"](x / scale, y / scale);
		} else {
			ret.push({x:x,y:y});
		}
	}
	if(ctx) {
		ctx.stroke()
		ctx.restore();
	};
	return ret;
}

function draw3PointRect(
	ctx,
	points,
	style = 'rgba(255,0,0,0.6)',
	fill = true,
	lineWidth,
	mouseX = null,
	mouseY = null,
	scale = window.CURRENT_SCENE_DATA.scale_factor,
	replacefog = false,
	islight = false,
	clear = false
) {


	ctx.save();
	ctx.beginPath();
	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor)	
	
	ctx.moveTo(points[0].x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, points[0].y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.lineWidth = lineWidth;
		
	points.forEach((vertice) => {
		ctx.lineTo(vertice.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, vertice.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	})

	if (mouseX !== null && mouseY !== null) {
		ctx.lineTo(mouseX/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, mouseY/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	}

	
	// draw a line between first 2 points
	if (points.length < 2){
		ctx.strokeStyle = style;
		ctx.stroke();
	}
	// any more we use the filltype to decide how the polygon is drawn
	else if(fill){
		if(!points[2]){
			points[2] = {x: mouseX, y: mouseY}
			ctx.lineTo(points[2].x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, points[2].y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		}

		let point4 = calculateFourthPoint(points[0], points[1], points[2]);

		ctx.lineTo(point4.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, point4.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		ctx.closePath();
		ctx.fillStyle = style;
		if(clear){
			ctx.fillStyle = "#000";
			ctx.globalCompositeOperation = 'destination-out';
			ctx.fill();
			ctx.fillStyle = style;
			ctx.globalCompositeOperation = 'source-over';
		}
		ctx.fill();
		if(!islight){
			if(replacefog && window.DM)
			{
				ctx.strokeStyle = 'rgba(0,0,0,0.1)';
				ctx.stroke();
			}
			else if(replacefog){
				ctx.strokeStyle = 'rgba(0,0,0,1)';
				ctx.stroke();
			}
		}

		
	}
	else{
		if(!points[2]){
			points[2] = {x: mouseX, y: mouseY}
			ctx.lineTo(points[2].x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, points[2].y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		}
		let point4 = calculateFourthPoint(points[0], points[1], points[2]);
		ctx.lineTo(point4.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, point4.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
		ctx.closePath();
		ctx.strokeStyle = style;
		ctx.stroke();
	}
	ctx.restore();
}
function calculateFourthPoint(point1, point2, point3) {
    let length = Math.sqrt(Math.pow(point2.x - point1.x, 2) + Math.pow(point2.y - point1.y, 2));
    let angle = Math.atan2(point2.y - point1.y, point2.x - point1.x);
    let dx = Math.cos(angle) * length;
    let dy = Math.sin(angle) * length;
    return { x: point3.x - dx, y: point3.y - dy };
}
function clear_temp_canvas(playerId=window.PLAYER_ID){
	window.temp_context.clearRect(0, 0, window.temp_canvas.width, window.temp_canvas.height); 
}

function bucketFill(ctx, mouseX, mouseY, fogStyle = 'rgba(0,0,0,0)', fogType = 0, islight = false, distance1 = 10000, distance2, blur = 0, darknessMoved = false, allWalls, wallCache){
	if(window.PARTICLE == undefined){
		initParticle(new Vector(200, 200), 1);
	}
	ctx.save();
	let fog = true;
  	particleUpdate(mouseX, mouseY); // moves particle
	
  	

	wallCache = wallCache ?? buildWallCache(allWalls);

	if(!islight){
		particleLook(ctx, allWalls, undefined, fog, fogStyle, fogType, true, islight, undefined, blur, 0, wallCache); 
		return;
	}

	const isBlur = parseInt(blur) > 0;
	const bucketFillCtx = window.offScreenCombineContext;
	bucketFillCtx.clearRect(0, 0, bucketFillCtx.canvas.width, bucketFillCtx.canvas.height);

	bucketFillCtx.globalCompositeOperation = "lighten";
	bucketFillCtx.filter = isBlur ? `blur(${parseInt(blur)}px)` : `none`;

	const scaleFactor = window.CURRENT_SCENE_DATA.scale_factor ?? 1;
	const scaledMouseX = mouseX * scaleFactor;
	const scaledMouseY = mouseY * scaleFactor;
	const colorValues = fogStyle
				.replace(/\s+/g, '')
				.match(/^rgba?\((\d{1,3}\.?\d*),(\d{1,3}\.?\d*),(\d{1,3}\.?\d*)(?:,([01]?\.?\d*))?\)$/i);
	const isBlack = colorValues && parseInt(colorValues[1]) === 0 && parseInt(colorValues[2]) === 0 && parseInt(colorValues[3]) === 0;
	if (distance1 != 0) {
		drawCircle(bucketFillCtx, scaledMouseX, scaledMouseY, distance1 * scaleFactor, fogStyle, true, 0);
	}
	if (distance2 != undefined) {
		function halfLuminosity(rgbaStr) {
			const m = rgbaStr
				.replace(/\s+/g, '')
				.match(/^rgba?\((\d{1,3}\.?\d*),(\d{1,3}\.?\d*),(\d{1,3}\.?\d*)(?:,([01]?\.?\d*))?\)$/i);
			if (!m)
				return rgbaStr;

			let r = m[1] * 0.5;
			let g = m[2] * 0.5;
			let b = m[3] * 0.5;
			const a = m[4] !== undefined ? parseFloat(m[4]) : 1;


			return `rgba(${r}, ${g}, ${b}, ${a})`
		}
		distance2 += distance1;
		drawCircle(bucketFillCtx, scaledMouseX, scaledMouseY, distance2 * scaleFactor, halfLuminosity(fogStyle), true, 0);
	}
	if (window.lightDrawingLosCache == undefined) {
		window.lightDrawingLosCache = {};
	}
	const cacheKey = `${mouseX},${mouseY},${distance1 ?? 0},${distance2 ?? 0}`;
	const cachedData = window.lightDrawingLosCache[cacheKey];
	bucketFillCtx.filter = "none";
	bucketFillCtx.globalCompositeOperation = "destination-in";
	if (cachedData !== undefined &&
		!darknessMoved &&
		cachedData.wallLength == allWalls.length &&
		cachedData.sceneId == window.CURRENT_SCENE_DATA.id &&
		cachedData.scaleChecked == window.CURRENT_SCENE_DATA.scale_factor) {
		drawPolygon(bucketFillCtx, cachedData.lightPolygon, "#000", true);
	}
	else {
		particleLook(bucketFillCtx, allWalls, undefined, fog, undefined, fogType, false, islight, undefined, 0, 0, wallCache);
		drawPolygon(bucketFillCtx, window.lightPolygon, "#000", true);
		window.lightDrawingLosCache[cacheKey] = {
			lightPolygon: window.lightPolygon,
			wallLength: allWalls.length,
			sceneId: window.CURRENT_SCENE_DATA.id,
			scaleChecked: window.CURRENT_SCENE_DATA.scale_factor
		}
	}
	if(isBlack)
		ctx.globalCompositeOperation = 'hard-light';
	else
		ctx.globalCompositeOperation = 'lighten';
	ctx.drawImage(window.offScreenCombine, 0, 0);
	ctx.restore();

}

function save3PointRect(e){
	const polygonPoints = joinPointsArray(window.BEGIN_MOUSEX, window.BEGIN_MOUSEY);
	let data;
	if (window.DRAWFUNCTION === "hide" || window.DRAWFUNCTION === "reveal"){
		data = [
			polygonPoints,
			null,
			null,
			null,
			5,
			fog_type_to_int(), 
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion
		];
		window.REVEALED.push(data);
		redraw_fog();
	}
	else if(window.DRAWFUNCTION === "wall"){

		polygonPoints[3] = calculateFourthPoint(polygonPoints[0], polygonPoints[1], polygonPoints[2]);
		let undoArray = []
		for(let point = 0; point<polygonPoints.length; point++){
			if(point<3){
				data = ['line',
				"wall",
				window.DRAWCOLOR,
				polygonPoints[point].x,
				polygonPoints[point].y,
				polygonPoints[point+1].x,
				polygonPoints[point+1].y,
				window.LINEWIDTH,
				window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				0,
				window.wallBottom,
				window.wallTop];
			}
			else{
			data = ['line',
				"wall",
				window.DRAWCOLOR,
				polygonPoints[point].x,
				polygonPoints[point].y,
				polygonPoints[0].x,
				polygonPoints[0].y,
				window.LINEWIDTH,
				window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
				0,
				window.wallBottom,
				window.wallTop];
			}
			window.DRAWINGS.push(data);
			undoArray.push([...data]);
		}

		pushWallUndo({
			undo: [...undoArray]
		});


		window.MOUSEDOWN = false;
		redraw_light_walls({wallsChanged: true});
        redraw_drawn_light(); // could limit this to point line of sight tool drawings
		redraw_drawings(); // could limit this to point line of sight tool drawings
		redraw_fog(); // could limit this to point line of sight tool drawings
		redraw_elev(); // could limit this to point line of sight tool drawings
        redraw_light();
	}
	else if(window.DRAWFUNCTION === "elev"){
		data = [
			'3pointRect',
			'elev',
			window.mapElev,
			polygonPoints,
			null,
			null,
			null,
			window.LINEWIDTH,
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion
		];
		window.DRAWINGS.push(data);	
		redraw_elev();
		redraw_drawn_light();
		redraw_drawings();
	}
	else{
		data = [
			'3pointRect',
			window.DRAWTYPE,
			(window.DRAWDAYLIGHT) ? window.DRAWDAYLIGHT : window.DRAWCOLOR,
			polygonPoints,
			null,
			null,
			null,
			window.LINEWIDTH,
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
			window.DRAWLOCATION,
			window.LINEBLUR
		];
		window.DRAWINGS.push(data);	
		redraw_drawn_light();
		redraw_drawings();
	}
	clear_temp_canvas()

	if (window.DRAWFUNCTION === "draw" || window.DRAWFUNCTION === "wall" || window.DRAWFUNCTION === 'elev') {
		sync_drawings({wallsChanged: window.DRAWFUNCTION === "wall"});
	} else {
		sync_fog();
	}
	window.BEGIN_MOUSEX = [];
	window.BEGIN_MOUSEY = [];
}

function save3PointRound(e){  //only used for wall currently
	if(window.DRAWFUNCTION !== "wall") return; //error?
	let undoArray = []
	const polygonPoints = draw3PointRound(null, joinPointsArray(window.BEGIN_MOUSEX, window.BEGIN_MOUSEY), scale=window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion);
	for(let point = 0; point<polygonPoints.length - 1; point++){
		const l = ['line',
			"wall",
			window.DRAWCOLOR,
			polygonPoints[point].x,
			polygonPoints[point].y,
			polygonPoints[point+1].x,
			polygonPoints[point+1].y,
			window.LINEWIDTH,
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
			0,
			window.wallBottom,
			window.wallTop];
		window.DRAWINGS.push(l);
		undoArray.push(l);
	}
	pushWallUndo({
		undo: [...undoArray]
	});
	window.MOUSEDOWN = false;
	redraw_light_walls({wallsChanged: true});
	redraw_drawn_light(); // could limit this to point line of sight tool drawings
	redraw_drawings(); // could limit this to point line of sight tool drawings
	redraw_fog(); // could limit this to point line of sight tool drawings
	redraw_elev(); // could limit this to point line of sight tool drawings
	redraw_light();
	clear_temp_canvas()
	sync_drawings({wallsChanged: true});
	window.BEGIN_MOUSEX = [];
	window.BEGIN_MOUSEY = [];
}

function savePolygon(e) {
	const polygonPoints = joinPointsArray(window.BEGIN_MOUSEX, window.BEGIN_MOUSEY);
	let data;
	if (window.DRAWFUNCTION === "hide" || window.DRAWFUNCTION === "reveal"){
		data = [
			polygonPoints,
			null,
			null,
			null,
			3,
			fog_type_to_int(), 
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion
		];
		window.REVEALED.push(data);
		redraw_fog();
	}
	else if(window.DRAWFUNCTION === "elev"){
		data = [
			'polygon',
			'elev',
			window.mapElev,
			polygonPoints,
			null,
			null,
			null,
			window.LINEWIDTH,
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion
		];
		window.DRAWINGS.push(data);
		redraw_elev();
		redraw_drawn_light();
		redraw_drawings();
	}
	else if(window.DRAWFUNCTION === 'audio-polygon'){
		const token = window.TOKEN_OBJECTS[window.drawingAudioTokenId];
		token.options.audioChannel.audioArea = polygonPoints;
		token.options.audioChannel.audioAreaOrigScale = window.CURRENT_SCENE_DATA.scale_factor;
		token.place_sync_persist();
		debounceAudioChecks();
		delete window.drawingAudioTokenId 
		delete window.drawAudioPolygon
	}
	else if(window.DRAWFUNCTION === 'token-wall-polygon'){
		const token = window.TOKEN_OBJECTS[window.drawingTokenWallTokenId];
		const polygon = createTokenWallPolygon(token, polygonPoints);
		const option = window.drawingTokenPolygonOption ?? 'tokenWallPoly';
		if (option === 'tokenWallPoly') {
			appendTokenWallPolygon(token, polygon);
		} else {
			token.options[option] = polygon;
		}
		token.place_sync_persist();
		do_check_token_visibility();
	}
	else{
		data = [
			'polygon',
			window.DRAWTYPE,
			(window.DRAWDAYLIGHT) ? window.DRAWDAYLIGHT : window.DRAWCOLOR,
			polygonPoints,
			null,
			null,
			null,
			window.LINEWIDTH,
			window.CURRENT_SCENE_DATA.scale_factor*window.CURRENT_SCENE_DATA.conversion,
			window.DRAWLOCATION,
			window.LINEBLUR
		];
		window.DRAWINGS.push(data);
		redraw_drawn_light();
		redraw_drawings();
	}
	clear_temp_canvas()

	if (window.DRAWFUNCTION === "draw" || window.DRAWFUNCTION === 'elev') {
		sync_drawings();
	} else if(window.DRAWFUNCTION === "hide" || window.DRAWFUNCTION === "reveal") {
		sync_fog();
	} else if(window.DRAWFUNCTION === 'token-wall-polygon'){
		const continueDrawing = (window.drawingTokenPolygonOption ?? 'tokenWallPoly') === 'tokenWallPoly' && (e.shiftKey || shiftHeld);
		if (!continueDrawing) {
			delete window.drawingTokenWallTokenId
			delete window.drawTokenWallPolygon
			delete window.drawingTokenPolygonOption;
			clearTokenWallPreview();
		} else{
			drawTokenWallPreview(window.drawingTokenWallTokenId);
		}
	}
	window.BEGIN_MOUSEX = [];
	window.BEGIN_MOUSEY = [];
}

function createTokenWallPolygon(token, polygonPoints, isLine = false) {
	const relativePoints = polygonPoints.map(point => ({
		x: point.x - parseFloat(token.options.left),
		y: point.y - parseFloat(token.options.top)
	}));
	return {
		origImageSize: token.options.imageSize ?? 1,
		origRot: token.options.rotation ?? 0,
		origScale: window.CURRENT_SCENE_DATA.scale_factor ?? 1,
		origSize: token.options.size,
		...(isLine ? { isLine: true } : {}),
		relativePoints
	};
}

function appendTokenWallPolygon(token, polygon) {
	const existingPolygons = token.options.tokenWallPoly;
	token.options.tokenWallPoly = existingPolygons == undefined
		? [polygon]
		: Array.isArray(existingPolygons)
			? [...existingPolygons, polygon]
			: [existingPolygons, polygon];
}

function finishTokenWallLineDrawing(e) {
	delete window.drawingTokenWallTokenId;
	delete window.drawTokenWallLine;
	delete window.drawingTokenPolygonOption;
	delete window.drawingTokenWallLineStart;
	window.MOUSEDOWN = false;
	window.BEGIN_MOUSEX = [];
	window.BEGIN_MOUSEY = [];
	clear_temp_canvas();
	clearTokenWallPreview();
	if (e.data) {
		const drawData = get_draw_data(e.data.clicked, e.data.menu);
		window.DRAWSHAPE = drawData.shape;
		window.DRAWFUNCTION = drawData.function;
		$("#capture_mouse").css("z-index", drawData.function === 'select' ? '25' : '50');
	}
}

function saveTokenWallLine(e, mouseX, mouseY) {
	const tokenId = window.drawingTokenWallTokenId;
	const token = window.TOKEN_OBJECTS[tokenId];
	if (!token) {
		console.error(`Unable to save token wall line: token ${tokenId} is no longer available.`);
		finishTokenWallLineDrawing(e);
		return;
	}
	if (token.options.tokenStyleSelect === 'roof') {
		finishTokenWallLineDrawing(e);
		return;
	}
	const end = { x: mouseX, y: mouseY };
	const storedStart = window.drawingTokenWallLineStart;
	const mouseDownStart = { x: window.BEGIN_MOUSEX, y: window.BEGIN_MOUSEY };
	const start = storedStart || (mouseDownStart.x !== end.x || mouseDownStart.y !== end.y ? mouseDownStart : undefined);
	if (!start) {
		window.drawingTokenWallLineStart = end;
		window.MOUSEDOWN = false;
		window.BEGIN_MOUSEX = [];
		window.BEGIN_MOUSEY = [];
		clear_temp_canvas();
		return;
	}

	if (start.x !== end.x || start.y !== end.y) {
		appendTokenWallPolygon(token, createTokenWallPolygon(token, [start, end], true));
		if (window.visionBlockingTokenCache?.[tokenId] != undefined)
			delete window.visionBlockingTokenCache[tokenId];
		token.place_sync_persist();
		do_check_token_visibility();
		drawTokenWallPreview(tokenId);
	}

	if (e.shiftKey || shiftHeld)
		window.drawingTokenWallLineStart = end;
	else
		delete window.drawingTokenWallLineStart;
	window.MOUSEDOWN = false;
	window.BEGIN_MOUSEX = [];
	window.BEGIN_MOUSEY = [];
	clear_temp_canvas();
}

function joinPointsArray(pointsX, pointsY) {
	return pointsX.map((pointX, i) => {
		return { x: pointX, y: pointsY[i] };
	});
}

function isPointWithinDistance(points1, points2) {
	return Math.abs(points1.x - points2.x) <= POLYGON_CLOSE_DISTANCE
			&& Math.abs(points1.y - points2.y) <= POLYGON_CLOSE_DISTANCE;
}
function clear3PointRect (ctx, points, scale = window.CURRENT_SCENE_DATA.scale_factor, layeredFog = false) {

	/*
	 * globalCompositeOperation does not accept alpha transparency,
	 * need to set it to opaque color.
	 */
	ctx.save();
	ctx.fillStyle = "#000";
	ctx.globalCompositeOperation = 'destination-out';
	ctx.beginPath();
	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor)	
	ctx.moveTo(points[0].x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, points[0].y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	points.forEach((vertice) => {
		ctx.lineTo(vertice.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, vertice.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	})
	let point4 = calculateFourthPoint(points[0], points[1], points[2]);
	ctx.lineTo(point4.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, point4.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.closePath();
	ctx.fill();
	if(!layeredFog)
		ctx.stroke();
	ctx.restore();
	ctx.globalCompositeOperation = "source-over";
}
function clearPolygon (ctx, points, scale = window.CURRENT_SCENE_DATA.scale_factor, layeredFog = false) {

	/*
	 * globalCompositeOperation does not accept alpha transparency,
	 * need to set it to opaque color.
	 */
	ctx.save();
	ctx.fillStyle = "#000";
	ctx.globalCompositeOperation = 'destination-out';
	ctx.beginPath();
	let adjustScale = (scale/window.CURRENT_SCENE_DATA.scale_factor)	
	ctx.moveTo(points[0].x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, points[0].y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	points.forEach((vertice) => {
		ctx.lineTo(vertice.x/adjustScale/window.CURRENT_SCENE_DATA.scale_factor, vertice.y/adjustScale/window.CURRENT_SCENE_DATA.scale_factor);
	})
	ctx.closePath();
	ctx.fill();
	if(!layeredFog)
		ctx.stroke();
	ctx.restore();
	ctx.globalCompositeOperation = "source-over";
}

function clearCircle(ctx, centerX, centerY, radius)
{
	radius = Math.max(0, radius);
	ctx.save();
	ctx.beginPath();
	ctx.fillStyle = "rgba(0,0,0,0);"
	ctx.arc(centerX/window.CURRENT_SCENE_DATA.scale_factor, centerY/window.CURRENT_SCENE_DATA.scale_factor, radius/window.CURRENT_SCENE_DATA.scale_factor, 0, 2 * Math.PI, false);
	ctx.clip();
	ctx.clearRect(centerX/window.CURRENT_SCENE_DATA.scale_factor - radius/window.CURRENT_SCENE_DATA.scale_factor, centerY/window.CURRENT_SCENE_DATA.scale_factor - radius/window.CURRENT_SCENE_DATA.scale_factor, radius * 2/window.CURRENT_SCENE_DATA.scale_factor, radius * 2/window.CURRENT_SCENE_DATA.scale_factor);
	ctx.restore();
}

function drawClosingArea(ctx, pointX, pointY) {
	ctx.strokeStyle = "#00FFFF";
	ctx.lineWidth = "2";
	ctx.beginPath();
	ctx.rect(
		pointX/window.CURRENT_SCENE_DATA.scale_factor - POLYGON_CLOSE_DISTANCE,
		pointY/window.CURRENT_SCENE_DATA.scale_factor - POLYGON_CLOSE_DISTANCE,
		POLYGON_CLOSE_DISTANCE * 2,
		POLYGON_CLOSE_DISTANCE * 2);
	ctx.stroke();
}

function init_ruler_menu(buttons){
	const storedRulerSelection = localStorage.getItem('RulerSettings' + window.gameid);
	let ruler_menu = $("<div id='ruler_menu' class='top_menu'></div>");
	ruler_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='ruler_raw' class='ddbc-tab-options__header-heading drawbutton menu-option ruler-option ${(storedRulerSelection == 'raw' || storedRulerSelection == null) ? 'button-enabled ddbc-tab-options__header-heading--is-active' : ''}'
				data-shape='line' data-function="measure" data-type="raw" data-unique-with="ruler" >
					${window.CURRENT_SCENE_DATA.fpsq} ${window.CURRENT_SCENE_DATA.upsq} per Grid
			</button>
		</div>`);
		ruler_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='ruler_fiveten' class='ddbc-tab-options__header-heading drawbutton menu-option ruler-option ${(storedRulerSelection == 'fiveten')? 'button-enabled ddbc-tab-options__header-heading--is-active' : ''}'
				data-shape='line' data-function="measure" data-type="fiveten" data-unique-with="ruler" >
					${parseFloat(window.CURRENT_SCENE_DATA.fpsq)} ${parseFloat(window.CURRENT_SCENE_DATA.fpsq)*2} ${parseFloat(window.CURRENT_SCENE_DATA.fpsq)} diagonal
			</button>
		</div>`);
	ruler_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='ruler_euc' class='ddbc-tab-options__header-heading drawbutton menu-option ruler-option ${(storedRulerSelection == 'euclidean')? 'button-enabled ddbc-tab-options__header-heading--is-active' : ''}'
				data-shape='line' data-function="measure" data-type="euclidean" data-unique-with="ruler" >
					Euclidean
			</button>
		</div>`);


	ruler_menu.css("position", "fixed");
	ruler_menu.css("top", "25px");
	ruler_menu.css("width", "110px");
	ruler_menu.css('background', "url('/content/1-0-1487-0/skins/waterdeep/images/mon-summary/paper-texture.png')")
	$("body").append(ruler_menu);


	let ruler_button = $("<button style='display:inline;width:75px;' id='ruler_button' data-name='Ruler (R)' class='drawbutton hasTooltip menu-button hideable ddbc-tab-options__header-heading'><span class='button-text'><u>R</u>ULER</span></button>");


	ruler_button.off('click.update').on('click.update', function(){
		$('#ruler_raw').text(`${window.CURRENT_SCENE_DATA.fpsq} ${window.CURRENT_SCENE_DATA.upsq} per Grid`);
		$('#ruler_fiveten').text(`${parseFloat(window.CURRENT_SCENE_DATA.fpsq)} ${parseFloat(window.CURRENT_SCENE_DATA.fpsq)*2} ${parseFloat(window.CURRENT_SCENE_DATA.fpsq)} diagonal`);
	});

	ruler_menu.find('button').off('click.store').on('click.store', function(){
		localStorage.setItem('RulerSettings' + window.gameid, $(this).attr('data-type'));
	})

	buttons.append(ruler_button);

	ruler_menu.css("left", ruler_button.position().left);

}

function init_fog_menu(buttons){



	let fog_menu = $("<div id='fog_menu' class='top_menu'></div>");
	fog_menu.append("<div class='menu-subtitle' data-skip='true'>Reveal</div>");
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_square_r' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option button-enabled ddbc-tab-options__header-heading--is-active'
				data-shape='rect' data-function="reveal" data-unique-with="fog" >
					Square
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_square_r' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='3pointRect' data-function="reveal" data-unique-with="fog" >
					3p Rect
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_circle_r' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='arc' data-function="reveal" data-unique-with="fog" >
					Circle
				</button>
			</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_brush' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='brush' data-function="reveal" data-unique-with="fog">
					Brush
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_grid_brush_r' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='grid-brush' data-function="reveal" data-unique-with="fog">
					Grid Brush
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_polygon_r' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='polygon' data-function="reveal" data-unique-with="fog">
					Polygon
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_paint_r' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='paint-bucket' data-function="reveal" data-unique-with="fog">
					Point LoS Fill
			</button>
		</div>`);

	let clear_button = $("<button class='ddbc-tab-options__header-heading menu-option' data-skip='true' >ALL</button>");
	clear_button.click(function() {

		r = confirm("This will delete all FOG zones and REVEAL ALL THE MAP to the player. THIS CANNOT BE UNDONE. Are you sure?");
		if (r == true) {
			window.REVEALED = [[0, 0, 0, 0, 2, 0]];

			redraw_fog();
			sync_fog();
		}
	});

	fog_menu.append($("<div class='ddbc-tab-options--layout-pill' data-skip='true' />").append(clear_button));
	fog_menu.append("<div class='menu-subtitle' data-skip='true'>Hide</div>");
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_square_h' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='rect' data-function="hide" data-unique-with="fog" >
					Square
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_square_h' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='3pointRect' data-function="hide" data-unique-with="fog" >
					3p Rect
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_circle_h' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='arc' data-function="hide" data-unique-with="fog" >
					Circle
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_brush' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='brush' data-function="hide" data-unique-with="fog">
					Brush
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_grid_brush_h' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='grid-brush' data-function="hide" data-unique-with="fog">
					Grid Brush
			</button>
		</div>`);
	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_polygon_h' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='polygon' data-function="hide" data-unique-with="fog">
					Polygon
			</button>
		</div>`);
		fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='fog_paint_h' class='ddbc-tab-options__header-heading drawbutton menu-option fog-option'
				data-shape='paint-bucket' data-function="hide" data-unique-with="fog">
					Point LoS Fill
			</button>
		</div>`);



	let hide_all_button = $("<button class='ddbc-tab-options__header-heading menu-option'>ALL</button>");
	hide_all_button.click(function() {
		r = confirm("This will delete all FOG zones and HIDE ALL THE MAP to the player. THIS CANNOT BE UNDONE. Are you sure?");
		if (r == true) {
			window.REVEALED = [];
			redraw_fog();
			sync_fog();
		}
	});

	fog_menu.append($("<div class='ddbc-tab-options--layout-pill' data-skip='true'/>").append(hide_all_button));
	fog_menu.append("<div class='menu-subtitle'>Line Width</div>");
	fog_menu.append(`
		<div>
			<input id='draw_line_width' data-required="draw_line_width" type='number' style='width:90%' min='1'
			value='${window.CURRENT_SCENE_DATA.hpps}' class='drawWidthSlider'>
		</div>`
	);
	fog_menu.append("<div class='menu-subtitle'>Controls</div>");

	fog_menu.append(
		`<div class='ddbc-tab-options--layout-pill' data-skip='true'>
			<button class='ddbc-tab-options__header-heading menu-option' id='fog_undo'>
				UNDO
			</button>
		</div>`)
	fog_menu.css("position", "fixed");
	fog_menu.css("top", "25px");
	fog_menu.css("width", "90px");
	fog_menu.css('background', "url('/content/1-0-1487-0/skins/waterdeep/images/mon-summary/paper-texture.png')")
	$("body").append(fog_menu);
	fog_menu.find("#fog_undo").click(function(){
		window.REVEALED.pop();
		redraw_fog();
		sync_fog();
	});

	let fog_button = $("<button style='display:inline;width:75px;' id='fog_button' data-name='Fog (F)' class='drawbutton hasTooltip menu-button hideable ddbc-tab-options__header-heading'><span class='button-text'><u>F</u>OG</span></button>");

	buttons.append(fog_button);
	fog_menu.css("left", fog_button.position().left);
}
function get_available_doors(){
    return {
		0: `door`,
		1: `window`,
		2: `Locked Door`,
		3: `Locked Window`,
		4: `Secret Door`,
		5: `Secret Locked Door`,
		6: `Secret Window`,
		7: `Secret Locked Window`,
		8: `Curtain`,
		9: `Locked Curtain`,
		10: `Secret Curtain`,
		11: `Secret Locked Curtain`,
		12: `Portal`,
		13: `Secret Portal`
	}
}

function init_draw_menu(buttons){
	let draw_menu = $("<div id='draw_menu' class='top_menu'></div>");
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_rect' class='drawbutton menu-option  ddbc-tab-options__header-heading button-enabled ddbc-tab-options__header-heading--is-active'
				data-shape="rect" data-function="draw" data-unique-with="draw">
					Rectangle
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_rect' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape="3pointRect" data-function="draw" data-unique-with="draw">
					3p Rect
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_circle' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='arc' data-function="draw" data-unique-with="draw">
					Circle
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_cone' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='cone' data-function="draw" data-unique-with="draw">
					Cone
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='line' data-function="draw" data-unique-with="draw">
					Line
			</button>
			</div>`);
		draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_brush' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='brush' data-function="draw" data-unique-with="draw">
					Brush
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_brush_arrow' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='brush-arrow' data-function="draw" data-unique-with="draw">
					Arrow
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_polygon' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='polygon' data-function="draw" data-unique-with="draw">
				 	Polygon
			</button>
		</div>`);
	if(window.DM){
		draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='paint-bucket' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='paint-bucket' data-function="draw" data-unique-with="draw">
				 	Point LoS Fill
			</button>
		</div>`);
	}
	draw_menu.append(`
        <input title='Background color' data-required="background_color" class='spectrum'
            id='background_color' name='background color' value='${(!window.DM) ? $('.ddbc-svg--themed path').css('fill') : '#e66465'}'/>
        `)

    let colorPickers = draw_menu.find('input.spectrum');
	colorPickers.spectrum({
		type: "color",
		showInput: true,
		showInitial: true,
		clickoutFiresChange: true
	});

    const colorPickerChange = function(e, tinycolor) {
		let color = `rgba(${tinycolor._r}, ${tinycolor._g}, ${tinycolor._b}, ${tinycolor._a})`;
        $(e.target).val(color)

	};
	draw_menu.find(".sp-replacer").attr("data-skip",'true')
	colorPickers.on('move.spectrum', colorPickerChange);   // update the token as the player messes around with colors
	colorPickers.on('change.spectrum', colorPickerChange); // commit the changes when the user clicks the submit button
	colorPickers.on('hide.spectrum', colorPickerChange);   // the hide event includes the original color so let's change it back when we get it


	draw_menu.append("<div class='menu-subtitle' data-skip='true'>Type</div>");
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button class='drawbutton menu-option ddbc-tab-options__header-heading button-enabled ddbc-tab-options__header-heading--is-active'
				data-key="fill" data-value='border' data-toggle='true' data-unique-with="fill">
				BORDER
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button class='drawbutton menu-option ddbc-tab-options__header-heading'
				data-key="fill" data-value='filled' data-toggle='true' data-unique-with="fill">
				FILLED
			</button>
		</div>`);
		draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button class='drawbutton menu-option ddbc-tab-options__header-heading'
				data-key="fill" data-value='dot' data-toggle='true' data-unique-with="fill">
				DOTTED
			</button>
		</div>`);
		draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button class='drawbutton menu-option ddbc-tab-options__header-heading'
				data-key="fill" data-value='dash' data-toggle='true' data-unique-with="fill">
				DASHED
			</button>
		</div>`);
		
	draw_menu.append("<div class='menu-subtitle'>Draw Location</div>");
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button class='drawbutton menu-option ddbc-tab-options__header-heading button-enabled ddbc-tab-options__header-heading--is-active'
				data-key="location" data-value='above' data-toggle='true' data-unique-with="location">
				ABOVE FOG
			</button>
		</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button class='drawbutton menu-option ddbc-tab-options__header-heading'
				data-key="location" data-value='below' data-toggle='true' data-unique-with="location">
				BELOW FOG
			</button>
		</div>`);

	draw_menu.append("<div class='menu-subtitle'>Line Width</div>");
	draw_menu.append(`
		<div>
			<input id='draw_line_width' data-required="draw_line_width" type='number' style='width:90%' min='1'
			value='6' class='drawWidthSlider'>
		</div>`
	);
	draw_menu.append("<div class='menu-subtitle'>Blur</div>");
	draw_menu.append(`
		<div>
			<input id='draw_line_hardness' data-required="draw_line_hardness" type='number' style='width:90%' min='0'
			value='0' max='100' step='1' class='drawHardnessSlider'>
		</div>`
	);

	draw_menu.append(`<div class='menu-subtitle'>Controls</div>`);
	draw_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option data-skip='true''>
			<button id='draw_erase' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="eraser" data-unique-with="draw">
				 	Erase
			</button>
		</div>`);
	draw_menu.append(`
	<div class='ddbc-tab-options--layout-pill' data-skip='true'>
		<button class='ddbc-tab-options__header-heading  menu-option' id='draw_undo'>
			UNDO
		</button>
	</div>`);
	if(window.DM){

		draw_menu.append(
			`<div class='ddbc-tab-options--layout-pill' data-skip='true'>
				<button class='ddbc-tab-options__header-heading  menu-option' id='delete_drawing'>
					CLEAR DRAW
				</button>
			</div>`);
	}


	draw_menu.find("#delete_drawing").click(function() {
		r = confirm("DELETE ALL DRAWINGS (cannot be undone!)");
		if (r === true) {
			// keep only text, walls, light
			window.DRAWINGS = window.DRAWINGS.filter(d => d[0].includes("text") || d[1].includes('wall') || d[1].includes('light') || d[1].includes('elev'));
			redraw_drawings()
			sync_drawings()
		}
	});

	draw_menu.find("#draw_undo").click(function() {
		// start at the end
        let currentElement = window.DRAWINGS.length
        // loop from the last element and remove if it's not text
        if(!window.DM){
        	currentElement = window.playerDrawUndo.length;
        	 while (currentElement--) {
        	 	if(!window.DRAWINGS.some(d => JSON.stringify(d) == JSON.stringify(window.playerDrawUndo[currentElement]))){
        	 		window.playerDrawUndo.splice(currentElement, 1)
        	 	}
        	 	else{
        	 		break;
        	 	}	
        	 }
        	window.DRAWINGS = window.DRAWINGS.filter(d => JSON.stringify(d) != JSON.stringify(window.playerDrawUndo[window.playerDrawUndo.length-1]))
        	window.playerDrawUndo.splice(window.playerDrawUndo.length-1, 1)
		    redraw_drawn_light();
            redraw_drawings()
			sync_drawings({newDraw: false})
        }
        else{
	        while (currentElement--) {
	            if (!window.DRAWINGS[currentElement][0].includes("text") && !['wall', 'light', 'elev'].includes(window.DRAWINGS[currentElement][1])){     
	                window.DRAWINGS.splice(currentElement, 1)
	                redraw_drawn_light();
	                redraw_drawings()
					sync_drawings({newDraw: false})
	                break
	            }
	        }
        }

	});

	draw_menu.css("position", "fixed");
	draw_menu.css("top", "50px");
	draw_menu.css("width", "90px");
	draw_menu.css('background', "url('/content/1-0-1487-0/skins/waterdeep/images/mon-summary/paper-texture.png')")

	$("body").append(draw_menu);

	let draw_button = $("<button style='display:inline;width:75px' id='draw_button' data-name='Draw (D)' class='drawbutton hasTooltip menu-button hideable ddbc-tab-options__header-heading'><span class='button-text'><u>D</u>RAW</span></button>");

	buttons.append(draw_button);
	draw_menu.css("left",draw_button.position().left);
}
function init_walls_menu(buttons){
	let wall_menu = $("<div id='wall_menu' class='top_menu'></div>");
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='line' data-function="wall" data-unique-with="draw">
					Draw Wall
			</button>
		</div>`);
	const traceWallsDesc = `Drag to trace a wall path. The path is simplified into connected straight wall segments.`;
	const circularPolyDesc = `Draw a circular/arc polygon by clicking 3 points. First for starting point, second for size, third for arc length up to a full circle.`;
	wall_menu.append(
	`<div class='ddbc-tab-options--layout-pill' data-desc="${circularPolyDesc}">
		<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-shape='3pointRound' data-function="wall" data-unique-with="draw">
				CircularPoly
		</button>
	</div>`);
	const rectDesc = `Draw 4 walls in the shape of rectangle by dragging from one corner to the opposite corner.`;
	wall_menu.append(
	`<div class='ddbc-tab-options--layout-pill' data-desc="${rectDesc}">
		<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-shape='rect' data-function="wall" data-unique-with="draw">
				Rect Wall
		</button>
	</div>`);
	const pointRectDesc = `Draw 4 walls in the shape of a parallelogram by clicking 3 corners.`;
	wall_menu.append(
	`<div class='ddbc-tab-options--layout-pill' data-desc="${pointRectDesc}">
		<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-shape='3pointRect' data-function="wall" data-unique-with="draw">
				3p Rect
		</button>
	</div>`);
	wall_menu.append(
	`<div class='ddbc-tab-options--layout-pill' data-desc="${traceWallsDesc}">
		<button id='trace_walls' class='drawbutton menu-option ddbc-tab-options__header-heading'
			data-shape='brush' data-function="wall-trace" data-unique-with="draw">
				Trace Walls
		</button>
	</div>`);
	const heightConvertDesc = `Changes the base/top of all walls in a selected area to values below.`
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${heightConvertDesc}">
			<button id='draw_height_convert' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="wall-height-convert" data-unique-with="draw">
				 	Height Convert
			</button>
		</div>`);
	const wallTypeConvertDesc = `Changes the type of all regular walls in a selected area to be standard or object walls based on if the object wall toggle is enabled.`
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${wallTypeConvertDesc}">
			<button id='draw_height_convert' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="wall-type-convert" data-unique-with="draw">
					Object/Std Conv
		</div>`);
	const wallBaseDesc = `Sets the elevation of the base of the wall. 
Any token with elevation below this height will be able to see under the wall.
When left blank it is treated as negative infinity, preventing tokens from seeing under the wall.`
	wall_menu.append(`<div class='wall-input menu-subtitle' data-desc='${wallBaseDesc}'>Wall Base</div>`);
	wall_menu.append(
		`<div>
			<input id='wall_base_height' type='number' step='5' data-required="wall_base_height" style='width:90%'
			value='' >
		</div>`);
	const wallTopDesc = `Sets the elevation of the top of the wall. 
Any token with elevation above this height will be able to see over the wall.
When left blank it is treated as infinity, preventing tokens from seeing over the wall.`		
	wall_menu.append(`<div class='wall-input menu-subtitle' data-desc='${wallTopDesc}'>Wall Top</div>`);
	wall_menu.append(
		`<div>
			<input id='wall_top_height' type='number' step='5' data-required="wall_top_height" style='width:90%'
			value=''>
		</div>`);
    wall_menu.append("<div class='menu-subtitle'>Door/Windows</div>");
    wall_menu.append(
        `<div class='ddbc-tab-options--layout-pill'>
            <select id='door_types' class="ddbc-select ddbc-tab-options__header-heading" >
	            ${Object.entries(get_available_doors()).map(([k, doorType]) => {
				    	return `<option class="ddbc-tab-options__header-heading" value="${k}">${doorType}</option>`;
				   	}
				)}  
            </select>
        </div>
            `)
	wall_menu.append(
	`<div class='ddbc-tab-options--layout-pill menu-option'>
		<button id='draw_door' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-shape='line' data-function="wall-door" data-unique-with="draw">
			 	Draw Selected
		</button>
	</div>`);
	const wallToDesc = `A section of wall in the selected area will be converted to a door of the selected type.`		
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${wallToDesc}">
			<button id='draw_door_erase' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="wall-door-convert" data-unique-with="draw">
				 	Wall>Selected
			</button>
		</div>`);
	const doorCovertDesc = `Doors (any type) in the selected area will be converted to the selected door type.`	
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${doorCovertDesc}">
			<button id='draw_door_convert' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="door-door-convert" data-unique-with="draw">
				 	Door Convert
			</button>
		</div>`);
	wall_menu.append("<div class='menu-subtitle'>Controls</div>");
	const snapDesc = `Toggle to snap wall drawing to other nearby wall end points. This overrides grid snapping if enabled.`	
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${snapDesc}">
			<button id='snap_walls' data-key="snap_walls" data-value="true" data-toggle='true' class='drawbutton menu-option ddbc-tab-options__header-heading ${(window.snapWallsToggle) ? "button-enabled" : ''}'>
				Join Snap
			</button>
		</div>`);
	const objectWallDesc = `Toggle to draw Object Walls in place of regular walls. Object walls block vision at the 2nd wall of this type hit. Does not prevent movement into visible area.

Example usage: 

• Objects where you want art visible but don't want players seeing past, like a statue or foilage like bushes. 

• Drawing a 1 grid width area around the edge of a cliff, this allows those below to see the edge and only those standing at the edge to see down.
`
	wall_menu.append(
	`<div class='ddbc-tab-options--layout-pill' data-desc="${objectWallDesc}">
		<button id='object_wall' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-key="object_wall" data-value="terrain" data-toggle='true'>
				Object Wall
		</button>
	</div>`);
	const hiddenIconsDesc = `Toggle that makes the icon of drawn doors (any type) hidden to both DM and Player. DM's can still see and access them when walls are shown.`
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${hiddenIconsDesc}">
			<button id='draw_door_hidden' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-key="hidden_icon" data-toggle="true" data-value="true">
				 	Hidden Icons
			</button>
		</div>`);
	const editWallDesc = `Select wall points to edit. Once selected you can drag to move them or shift+drag to scale them.`
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${editWallDesc}">
			<button id='edit_wall' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="wall-edit" data-unique-with="draw">
				 	Edit Points
			</button>
		</div>`);
	const eraseLineDesc = `Erases all wall lines in a selected area. Only part of a line must be in the selection area.`	
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${eraseLineDesc}">
			<button id='draw_erase' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="wall-eraser-one" data-unique-with="draw">
				 	Erase Line
			</button>
		</div>`);
	const eraseAreaDesc = `Erases sections of walls in a selected area.`	
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${eraseAreaDesc}">
			<button id='draw_erase' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="wall-eraser" data-unique-with="draw">
				 	Erase Area
			</button>
		</div>`);
	const maskWallInput = $("<input type='file' accept='image/*' style='display:none' />");
	wall_menu.append(maskWallInput);
	const maskWallDesc = `Imports a transparency mask to create walls along the edges of the mask image.`	
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-desc="${maskWallDesc}">
			<button id='walls_from_mask' class='menu-option ddbc-tab-options__header-heading'>
				Walls From Mask
			</button>
		</div>`);
	wall_menu.find('#walls_from_mask').on('click', function() {
		maskWallInput.trigger('click');
	});
	maskWallInput.on('change', async function() {
		const file = this.files[0];
		if (!file) return;
		try {
			const count = await create_walls_from_mask_file(file);
			noisy_log(`Created ${count} walls from the mask.`);
		}
		catch (error) {
			noisy_log(error.message || 'Unable to create walls from this mask.');
		}
		this.value = '';
	});
	const showWallsDesc = `With this toggled the walls will remain visible to you with the walls menu closed (Shift+W). This allows you to interact with doors that have hidden icons or just see the walls when using other tools.`
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-skip="true" data-desc="${showWallsDesc}">
			<button id='show_walls' data-toggle='true' class='drawbutton menu-option ddbc-tab-options__header-heading ${(window.showWallsToggle) ? "button-enabled" : ''}'>
				Always Show
			</button>
		</div>`);
	const portalConfigDesc = `Open a window with this scenes portals and info on it. Will keep the window open as you switch scenes to help assign cross scene portal locations.`
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option' data-skip="true" data-desc="${portalConfigDesc}">
			<button id='portal_config' class='menu-option ddbc-tab-options__header-heading'>
				Portal Config
			</button>
		</div>`);
	wall_menu.append(`
			<div class='ddbc-tab-options--layout-pill' data-skip='true'>
				<button class='ddbc-tab-options__header-heading  menu-option' id='wall_undo'>
					UNDO
				</button>
			</div>`);
	wall_menu.append(
		`<div class='ddbc-tab-options--layout-pill' data-skip='true'>
			<button class='ddbc-tab-options__header-heading  menu-option' id='delete_walls'>
				CLEAR
			</button>
		</div>`);
 
	wall_menu.find("#delete_walls").click(function() {
		r = confirm("DELETE ALL WALLS (cannot be undone!)");
		if (r === true) {
			// keep only non wall
			window.selectedWalls = [];
			window.DRAWINGS = window.DRAWINGS.filter(d => d[1] !== "wall");
			for(let token in window.TOKEN_OBJECTS){
				if(window.TOKEN_OBJECTS[token].options.type=='door'){
					window.TOKEN_OBJECTS[token].delete(true);
				}
			}
			redraw_light_walls({wallsChanged: true});
			redraw_drawn_light(); // could limit this to point line of sight tool drawings
			redraw_drawings(); // could limit this to point line of sight tool drawings
			redraw_fog(); // could limit this to point line of sight tool drawings
			redraw_elev(); // could limit this to point line of sight tool drawings
			redraw_light();
			sync_drawings({wallsChanged: true});
		}
	});
	wall_menu.find("#wall_undo").click(function() {

        let wallUndo = window.wallUndo.pop();
        if(wallUndo){
        	if(wallUndo.undo != undefined){
				for(let i=0; i<wallUndo.undo.length; i++){
					let x = wallUndo.undo[i][3],
					y = wallUndo.undo[i][4],
					width = wallUndo.undo[i][5],
					height = wallUndo.undo[i][6];

					let tokenObject = window.TOKEN_OBJECTS[`${x}${y}${width}${height}${window.CURRENT_SCENE_DATA.id}`.replaceAll('.','')];		
					let doorInRedo = wallUndo.redo != undefined ? wallUndo.redo.filter(d=> d[3] == x && d[4] == y && d[5] == width && d[6] == height) : [];

					if(doorInRedo.length == 0 && tokenObject != undefined && tokenObject.options.type == 'door'){
						tokenObject.delete();
					}
	        		window.DRAWINGS = window.DRAWINGS.filter(d => !wallUndo.undo[i].every((value, index) => value === d[index]));
	        	}
	        }
	        if(wallUndo.redo != undefined){
	        	for(let i=0; i<wallUndo.redo.length; i++){
	        		window.DRAWINGS.push(wallUndo.redo[i])
	        	}
	        }
	        if(wallUndo.selectedWalls != undefined){
	        	window.selectedWalls = [...wallUndo.selectedWalls]
	        }
          	redraw_light_walls({wallsChanged: true});
	        redraw_drawn_light(); // could limit this to point line of sight tool drawings
			redraw_drawings(); // could limit this to point line of sight tool drawings
			redraw_fog(); // could limit this to point line of sight tool drawings
			redraw_elev(); // could limit this to point line of sight tool drawings
	        redraw_light();
			sync_drawings({wallsChanged: true});
        }   
	});
	wall_menu.find("#portal_config").click(function() {
		open_portal_config();
	})
	wall_menu.css("position", "fixed");
	wall_menu.css("top", "50px");
	wall_menu.css("width", "110px");
	wall_menu.css('background', "url('/content/1-0-1487-0/skins/waterdeep/images/mon-summary/paper-texture.png')")

	$("body").append(wall_menu);

	let wall_button = $("<button style='display:inline;width:75px' id='wall_button' data-name='Walls (W)' class='drawbutton hasTooltip menu-button hideable ddbc-tab-options__header-heading'><span class='button-text'><u>W</u>alls</span></button>");
	buttons.append(wall_button);
	wall_menu.css("left",wall_button.position().left);
}
function init_elev_menu(buttons){
	let elev_menu = $("<div id='elev_menu' class='top_menu'></div>");

	elev_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='polygon' data-function="elev" data-unique-with="draw">
					Elev Poly
			</button>
		</div>`);
	elev_menu.append(
	`<div class='ddbc-tab-options--layout-pill'>
		<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-shape='rect' data-function="elev" data-unique-with="draw">
				Elev Rect
		</button>
	</div>`);
	elev_menu.append(
	`<div class='ddbc-tab-options--layout-pill'>
		<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
			data-shape='3pointRect' data-function="elev" data-unique-with="draw">
				3p Rect
		</button>
	</div>`);
	elev_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_circle' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='arc' data-function="elev" data-unique-with="draw">
					Circle
			</button>
		</div>`);
	elev_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='paint-bucket' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='paint-bucket' data-function="elev" data-unique-with="draw">
				 	Point LoS Fill
			</button>
		</div>`);
	elev_menu.append("<div class='elev-input menu-subtitle'>Elevation</div>");
	elev_menu.append(
		`<div>
			<input id='elev_height' type='number' step='5' data-required="elev_height" style='width:90%'
			value='0' >
		</div>`);
	elev_menu.append(`<div class='ddbc-tab-options--layout-pill'>
			<button id='elev_legend' class='legend menu-option ddbc-tab-options__header-heading'
				data-shape='Legend' data-function="Legend" data-unique-with="Legend">
					Legend
			</button>
		</div>`)
	elev_menu.append("<div class='menu-subtitle'>Controls</div>");
	elev_menu.append(
	`<div class='ddbc-tab-options--layout-pill menu-option' data-skip='true'>
		<button id='show_elev' data-toggle='true' class='drawbutton menu-option ddbc-tab-options__header-heading'>
			Always Show
		</button>
	</div>`);
	elev_menu.append(`
			<div class='ddbc-tab-options--layout-pill' data-skip='true'>
				<button class='ddbc-tab-options__header-heading  menu-option' id='elev_undo'>
					UNDO
				</button>
			</div>`);
	elev_menu.append(
		`<div class='ddbc-tab-options--layout-pill' data-skip='true'>
			<button class='ddbc-tab-options__header-heading  menu-option' id='delete_elev'>
				CLEAR
			</button>
		</div>`);
 
	elev_menu.find("#delete_elev").click(function() {
		r = confirm("DELETE ALL MAP ELEVATION (cannot be undone!)");
		if (r === true) {
			// keep only non elev
			window.DRAWINGS = window.DRAWINGS.filter(d => d[1] !== "elev");
			redraw_elev();
			redraw_light_walls();
	        redraw_drawn_light();
	        redraw_light();
			sync_drawings();
		}
	});
	elev_menu.find("#elev_undo").click(function() {

        		// start at the end
        let currentElement = window.DRAWINGS.length
        // loop from the last element and remove if it's not text
        while (currentElement--) {
            if (window.DRAWINGS[currentElement][1] == 'elev'){
                window.DRAWINGS.splice(currentElement, 1)
                redraw_elev();
                redraw_light_walls(); 
		        redraw_drawn_light();
		        redraw_light();
				sync_drawings()
                break
            }
        }     
	});

	elev_menu.find("#elev_legend").click(function() {
        open_elev_legend();   
	});

	elev_menu.css("position", "fixed");
	elev_menu.css("top", "50px");
	elev_menu.css("width", "110px");
	elev_menu.css('background', "url('/content/1-0-1487-0/skins/waterdeep/images/mon-summary/paper-texture.png')")

	$("body").append(elev_menu);

	let elev_button = $("<button style='display:inline;width:75px' id='elev_button' data-name='Elevation (E)' class='drawbutton hasTooltip menu-button hideable ddbc-tab-options__header-heading'><span class='button-text'><u>E</u>levation</span></button>");
	elev_button.on('click', function(){
		redraw_elev();
	});
	buttons.append(elev_button);
	elev_menu.css("left",elev_button.position().left);
}

function init_vision_menu(buttons){
	function create_los_light_presets_edit() {
		const dialog = find_or_create_generic_draggable_window('edit_preset_light_dialog', 'Light Presets', false, false, undefined, 'fit-content', 'fit-content', '10%', '10%', false, 'input, button, select, .removePreset');
		dialog.find('.preset-scroll-container').remove();
		const scrollContainer = $(`<div class='preset-scroll-container'></div>`);
		dialog.append(scrollContainer);

		let upsq = 'ft';
		if (window.CURRENT_SCENE_DATA.upsq !== undefined && window.CURRENT_SCENE_DATA.upsq.length > 0) {
			upsq = window.CURRENT_SCENE_DATA.upsq;
		}
		let light_presets = $('<table id="light_presets_properties"/>');
		scrollContainer.append(light_presets);

		let titleRow = $(`
		<tr class='light_preset_title_row'>
				<th>
					Name
				</th>
				<th>
					Inner Light	
				</th>
				<th>
					Outer Light	
				</th>
				<th>
					Blur
				</th>
				<th>
					Color
				</th>
				<th>
				</th>
			</tr>
			`)
		light_presets.append(titleRow);
		for (let i = 0; i < LOS_PRESETS.length; i++) {
			let row = $(`
			<tr class='light_preset_row' data-index='${i}'>
				<td>
					<input class='light_preset_title' value='${LOS_PRESETS[i].name}'></input>
				</td>
				<td class="menu-inner-light" style='width:20%'>
					<div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
						<div class="token-image-modal-footer-title">Radius (${upsq})</div>
						<input class="light-radius" name="light1" type="text" value="${(LOS_PRESETS[i].light1?.feet) ? LOS_PRESETS[i].light1.feet : ``}" style="width: 3rem" />
					</div>

				</td>
				<td class="menu-outer-light"style='width:20%'>
					<div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
						<div class="token-image-modal-footer-title">Radius (${upsq})</div>
						<input class="light-radius" name="light2" type="text" value="${(LOS_PRESETS[i].light2?.feet) ? LOS_PRESETS[i].light2.feet : ``}" style="width: 3rem" />
					</div>
	
				</td>
				<td class="menu-outer-light">
					<div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px;display: flex;justify-content: center;">
						<input style='width:3rem' type='number' min='0' step='1' class="light-blur" name="blur" value="${(LOS_PRESETS[i].blur) ? LOS_PRESETS[i].blur : 0}">
					</div>
				</td>
				<td class="menu-outer-light" style="width:3rem">
					<div class="token-image-modal-footer-select-wrapper" style="padding-left: 2px">
						<input class="spectrum" name="light1Color" value="${(LOS_PRESETS[i].light1?.color) ? LOS_PRESETS[i].light1.color : `rgba(0, 0, 0, 0)`}" >
					</div>
				</td>
				<td><div class='removePreset'><svg class="" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><g transform="rotate(-45 50 50)"><rect></rect></g><g transform="rotate(45 50 50)"><rect></rect></g></svg></div></td>
			</tr>
		`)
			row.find('input.light_preset_title').off('change.name').on('change.name', function () {
				LOS_PRESETS[i].name = $(this).val().replaceAll(/['"<>]/g, '');
				localStorage.setItem('LOS_PRESETS', JSON.stringify(LOS_PRESETS));
				setPresetSelectOptions();
			})
			row.find('input[class*="radius"]').off('change.radius').on('change.radius', function () {
				let lightname = $(this).attr('name');
				LOS_PRESETS[i][lightname].feet = $(this).val();
				localStorage.setItem('LOS_PRESETS', JSON.stringify(LOS_PRESETS));
			})
			row.find('input[class*="blur"]').off('change.blur').on('change.blur', function () {
				LOS_PRESETS[i].blur = $(this).val();
				localStorage.setItem('LOS_PRESETS', JSON.stringify(LOS_PRESETS));
			})
			row.find('.removePreset').off('click.removePreset').on('click.removePreset', function () {
				LOS_PRESETS.splice(i, 1);
				localStorage.setItem('LOS_PRESETS', JSON.stringify(LOS_PRESETS));
				create_los_light_presets_edit();
				setPresetSelectOptions();
			})
			let colorPickers = row.find('input.spectrum');
			colorPickers.spectrum({
				type: "color",
				showInput: true,
				showInitial: true,
				containerClassName: 'prevent-sidebar-modal-close',
				clickoutFiresChange: true,
				appendTo: "parent"
			});

			const colorPickerChange = function (e, tinycolor) {
				let lightName = e.target.name.replace("Color", "");
				LOS_PRESETS[i][lightName].color = `rgba(${tinycolor._r}, ${tinycolor._g}, ${tinycolor._b}, ${tinycolor._a})`;
				noisy_log(lightName, e, tinycolor);
				localStorage.setItem('LOS_PRESETS', JSON.stringify(LOS_PRESETS));
			};
			colorPickers.on('move.spectrum', colorPickerChange);   // update the token as the player messes around with colors
			colorPickers.on('change.spectrum', colorPickerChange); // commit the changes when the user clicks the submit button
			colorPickers.on('hide.spectrum', colorPickerChange);   // the hide event includes the original color so let's change it back when we get it

			light_presets.append(row);

		}

		let addButton = $(`<div id='addAuraPreset'>+</div>`)

		addButton.off('click.addPreset').on('click.addPreset', function () {
			LOS_PRESETS.push({
				name: 'New Preset',
				light1: {
				},
				light2: {
				}
			});
			localStorage.setItem('LOS_PRESETS', JSON.stringify(LOS_PRESETS));
			create_los_light_presets_edit();
			setPresetSelectOptions();
		});
		light_presets.append(addButton);
	}
	let vision_menu = $("<div id='vision_menu' class='top_menu'></div>");

	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='vision_settings' class='settings menu-option  ddbc-tab-options__header-heading'
				data-shape='settings' data-function="settings" data-unique-with="settings">
					Settings <svg class='settings-gear' xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 1792 1792"><path d="M1152 896q0-106-75-181t-181-75-181 75-75 181 75 181 181 75 181-75 75-181zm512-109v222q0 12-8 23t-20 13l-185 28q-19 54-39 91 35 50 107 138 10 12 10 25t-9 23q-27 37-99 108t-94 71q-12 0-26-9l-138-108q-44 23-91 38-16 136-29 186-7 28-36 28h-222q-14 0-24.5-8.5t-11.5-21.5l-28-184q-49-16-90-37l-141 107q-10 9-25 9-14 0-25-11-126-114-165-168-7-10-7-23 0-12 8-23 15-21 51-66.5t54-70.5q-27-50-41-99l-183-27q-13-2-21-12.5t-8-23.5v-222q0-12 8-23t19-13l186-28q14-46 39-92-40-57-107-138-10-12-10-24 0-10 9-23 26-36 98.5-107.5t94.5-71.5q13 0 26 10l138 107q44-23 91-38 16-136 29-186 7-28 36-28h222q14 0 24.5 8.5t11.5 21.5l28 184q49 16 90 37l142-107q9-9 24-9 13 0 25 10 129 119 165 170 7 8 7 22 0 12-8 23-15 21-51 66.5t-54 70.5q26 50 41 98l183 28q13 2 21 12.5t8 23.5z"/></svg>
			</button>
		</div>`);
	vision_menu.append(`<div class='menu-subtitle'>Light Drawing</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_rect' class='drawbutton menu-option  ddbc-tab-options__header-heading button-enabled ddbc-tab-options__header-heading--is-active'
				data-shape="rect" data-function="draw" data-unique-with="draw">
					Rectangle
			</button>
		</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_rect' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape="3pointRect" data-function="draw" data-unique-with="draw">
					3p Rect
			</button>
		</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_circle' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='arc' data-function="draw" data-unique-with="draw">
					Circle
			</button>
		</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_cone' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='cone' data-function="draw" data-unique-with="draw">
					Cone
			</button>
		</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_line' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='line' data-function="draw" data-unique-with="draw">
					Line
			</button>
			</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_brush' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='brush' data-function="draw" data-unique-with="draw">
					Brush
			</button>
		</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='draw_polygon' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='polygon' data-function="draw" data-unique-with="draw">
				 	Polygon
			</button>
		</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='paint-bucket' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='paint-bucket' data-function="draw" data-unique-with="draw">
				 	Point LoS Fill
			</button>
		</div>`);

	let bucket_menu = $(`<div id='bucket_menu'></div>`);
    let LOS_PRESETS = [];
	if (localStorage.getItem('LOS_PRESETS') == null) {
		LOS_PRESETS = [
			{
				name: 'Candle (5/5)',
				light1: {
					feet: '5',
					color: 'rgba(255, 255, 255, 1)'
				},
				light2: {
					feet: '5'
				},
				blur: '5'
			},
			{
				name: 'Torch (20/20)',
				light1: {
					feet: '20',
					color: 'rgba(255, 255, 255, 1)'
				},
				light2: {
					feet: '20'
				},
				blur: '20'
			},
			{
				name: 'Lamp (15/30)',
				light1: {
					feet: '15',
					color: 'rgba(255, 255, 255, 1)'
				},
				light2: {
					feet: '30'
				},
				blur: '15'
			},
			{
				name: 'Lantern (30/30)',
				light1: {
					feet: '30',
					color: 'rgba(255, 255, 255, 1)'
				},
				light2: {
					feet: '30'
				},
				blur: '30'
			},
		]
	}
	else {
		LOS_PRESETS = JSON.parse(localStorage.getItem('LOS_PRESETS'));
	}
	const presetSelect = $(`<select></select >`)
	function setPresetSelectOptions() {
		presetSelect.empty();
		presetSelect.append(`<option value=""></option>`)
		for (let i = 0; i < LOS_PRESETS.length; i++) {
			presetSelect.append(`<option value="${LOS_PRESETS[i].name}">${LOS_PRESETS[i].name}</option>`)
		}
	}
	setPresetSelectOptions();
	bucket_menu.append(`<div class='menu-subtitle'>Presets: <button id="edit_los_preset">Edit</button></div>`);
	bucket_menu.find(`#edit_los_preset`).off('click.editPresets').on('click.editPresets', function () {
		create_los_light_presets_edit();
	})

	const presetContainer = $('<div>').append(presetSelect);
	bucket_menu.append(presetContainer);
	presetSelect.on("change", function (e) {

		let preset = e.target.value;
		let selectedPreset = LOS_PRESETS.filter(d => d.name == preset)[0]

		if (!selectedPreset) {
			console.warn("somehow got an unexpected preset", preset, e);
			return;
		}

		if (selectedPreset.light1.feet) {
			bucket_menu.find("#bucket_radius1").val(selectedPreset.light1.feet);
		}

		if (selectedPreset.light2.feet) {
			bucket_menu.find("#bucket_radius2").val(selectedPreset.light2.feet);
		}

		if (selectedPreset.light1.color) {
			vision_menu.find("input#background_color").spectrum("set", selectedPreset.light1.color);
			const colorData = vision_menu.find('#background_color').spectrum('get');
			vision_menu.find('#background_color').val(`rgba(${colorData._r}, ${colorData._g}, ${colorData._b}, ${colorData._a})`);
			vision_menu.find('#daylightbutton-enabled').click();
		}
		if (selectedPreset.blur) {
			vision_menu.find("#draw_line_hardness").val(selectedPreset.blur);
		}
	});
	bucket_menu.append(`<div class='menu-subtitle'>Inner Radius (${window.CURRENT_SCENE_DATA.upsq})</div>`);
	bucket_menu.append(`
		<div>
			<input id='bucket_radius1' data-required="draw_line_width" type='number' style='width:90%' min='0' step='5'
			value='' class='drawWidthSlider'>
		</div>`
	);
	bucket_menu.append(`<div class='menu-subtitle'>Outer Radius (${window.CURRENT_SCENE_DATA.upsq})</div>`);
	bucket_menu.append(`
		<div>
			<input id='bucket_radius2' data-required="draw_line_width" type='number' style='width:90%' min='0' step='5'
			value='' class='drawWidthSlider'>
		</div>`
	);
	vision_menu.find('#paint-bucket').parent().append(bucket_menu);
	vision_menu.append(`<div class='menu-subtitle'>Color Choice</div>`);
	vision_menu.append(`
        <input title='Background color' data-required="background_color" class='spectrum'
            id='background_color' name='background color' value='#fff'/>
        `)
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill'>
			<button id='daylight' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				 data-toggle='true' class='drawbutton menu-option ddbc-tab-options__header-heading'>
				 	Daylight
			</button>
		</div>`);

    let colorPickers = vision_menu.find('input.spectrum');
	colorPickers.spectrum({
		type: "color",
		showInput: true,
		showInitial: true,
		clickoutFiresChange: true
	});


    const colorPickerChange = function(e, tinycolor) {
		let color = `rgba(${tinycolor._r}, ${tinycolor._g}, ${tinycolor._b}, ${tinycolor._a})`;
        $(e.target).val(color)
	};
	let colorData = vision_menu.find('#background_color').spectrum('get');
	vision_menu.find('#background_color').val(`rgba(${colorData._r}, ${colorData._g}, ${colorData._b}, ${colorData._a})`);

	vision_menu.find(".sp-replacer").attr("data-skip",'true')
	colorPickers.on('move.spectrum', colorPickerChange);   // update the token as the player messes around with colors
	colorPickers.on('change.spectrum', colorPickerChange); // commit the changes when the user clicks the submit button
	colorPickers.on('hide.spectrum', colorPickerChange);   // the hide event includes the original color so let's change it back when we get it


	vision_menu.append("<div class='menu-subtitle'>Line Width</div>");
	vision_menu.append(`
		<div>
			<input id='draw_line_width' data-required="draw_line_width" type='number' style='width:90%' min='1'
			value='${window.CURRENT_SCENE_DATA.hpps}' class='drawWidthSlider'>
		</div>`
	);
	vision_menu.append("<div class='menu-subtitle'>Blur</div>");
	vision_menu.append(`
		<div>
			<input id='draw_line_hardness' data-required="draw_line_hardness" type='number' style='width:90%' min='0'
			value='0' max='100' step='1' class='drawHardnessSlider'>
		</div>`
	);

	vision_menu.append(`<div class='menu-subtitle'>Controls</div>`);
	vision_menu.append(
		`<div class='ddbc-tab-options--layout-pill menu-option data-skip='true''>
			<button id='draw_erase' class='drawbutton menu-option  ddbc-tab-options__header-heading'
				data-shape='rect' data-function="eraser" data-unique-with="draw">
				 	Erase
			</button>
		</div>`);

	vision_menu.append(`
	<div class='ddbc-tab-options--layout-pill' data-skip='true'>
		<button class='ddbc-tab-options__header-heading  menu-option' id='light_undo'>
			UNDO
		</button>
	</div>`);
	vision_menu.append(
	`<div class='ddbc-tab-options--layout-pill' data-skip='true'>
		<button class='ddbc-tab-options__header-heading  menu-option' id='delete_light'>
			CLEAR LIGHT
		</button>
	</div>`);

	vision_menu.find("#vision_settings").click(function() {
		let scene_index = window.ScenesHandler.scenes.findIndex(s => s.id === window.CURRENT_SCENE_DATA.id);
		edit_scene_vision_settings(scene_index);
	})

	vision_menu.find("#delete_light").click(function() {
		r = confirm("DELETE ALL DRAWN LIGHT (cannot be undone!)");
		if (r === true) {
			// keep only text
			window.DRAWINGS = window.DRAWINGS.filter(d => d[1] != 'light');
			redraw_drawn_light();
			redraw_drawings()
			sync_drawings()
		}
	});

	vision_menu.find("#light_undo").click(function() {
		// start at the end
        let currentElement = window.DRAWINGS.length
        // loop from the last element and remove if it's not text
        while (currentElement--) {
            if (window.DRAWINGS[currentElement][1].includes("light")){
                window.DRAWINGS.splice(currentElement, 1)
                redraw_drawn_light();
                redraw_drawings()
				sync_drawings()
                break
            }
        }
	});

	vision_menu.css("position", "fixed");
	vision_menu.css("top", "50px");
	vision_menu.css("width", "90px");
	vision_menu.css('background', "url('/content/1-0-1487-0/skins/waterdeep/images/mon-summary/paper-texture.png')")

	$("body").append(vision_menu);

	let vision_button = $("<button style='display:inline;width:75px' id='vision_button' data-name='Light/Vision (L)' class='drawbutton hasTooltip menu-button hideable ddbc-tab-options__header-heading'><span class='button-text'><u>L</u>IGHT/VISION</span></button>");

	buttons.append(vision_button);
	vision_menu.css("left",vision_button.position().left);
	bucket_menu.css({
		left: `${parseInt(vision_button.position().left)+100}px`,
		top: `${parseInt(vision_menu.find('#paint-bucket').position().top)+20}px`
	})
}


// helper functions
var degreeToRadian = function(degree) {
  return (degree / 180) * Math.PI;
};

// vector object
var Vector = function(x,y) {
  this.x = x;
  this.y = y;
};

// static vector object methods
Vector.fromAngle = function(angle, v) {
  if (v === undefined || v === null) {
    v = new Vector();
  }
  v.x = Math.cos(angle);
  v.y = Math.sin(angle);
  return v;
};

Vector.dist = function(v1, v2) {
  let dx = v1.x - v2.x,
      dy = v1.y - v2.y;
  return Math.sqrt(dx * dx + dy * dy);
};
Vector.sqDist = function (v1, v2) {
	let dx = v1.x - v2.x,
		dy = v1.y - v2.y;
	return (dx * dx + dy * dy);
};
// vector object instance methods
Vector.prototype.mag = function() {
  let x = this.x,
      y = this.y;
  return Math.sqrt(x * x + y * y);
};

Vector.prototype.div = function(v) {
  if (typeof v === 'number') {
    this.x /= v;
    this.y /= v;
  } else {
    this.x /= v.x;
    this.y /= v.y;
  }
};

Vector.prototype.normalize = function() {
  let m = this.mag();
  if (m > 0) {
    this.div(m);
  }
};

// boundary object a: vector, b: vector
var Boundary = function(aVec, bVec, type=0) {
  this.a = aVec;
  this.b = bVec;
  this.c = type;
};


// ray object
var Ray = function(pos, angle) {
  this.pos = pos;
  this.dir = Vector.fromAngle(angle);
};

/* test line used to show position a distribution of rays
Ray.prototype.draw = function(ctx) {
  ctx.translate(this.pos.x, this.pos.y);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(this.dir.x * 10, this.dir.y * 10);
  ctx.strokeStyle = "rgba(255, 255, 255, 1)";
  ctx.stroke();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}; */

Ray.prototype.cast = function(boundary) {
	if (boundary.radius !== undefined) {
		let u = {
			x: boundary.a.x - this.pos.x,
			y: boundary.a.y - this.pos.y
		}

		let scalar = (u.x * this.dir.x) + (this.dir.y * u.y);
		let u1 = {
			x: scalar * this.dir.x,
			y: scalar * this.dir.y
		};

		let u2 = new Vector(u.x - u1.x, u.y - u1.y);
		let d = Math.hypot(u2.x, u2.y);

		if (d >= boundary.radius) {
			return;
		}
		else {
			let m = Math.sqrt(boundary.radius ** 2 - d ** 2);
			let p1 = new Vector(this.pos.x + u1.x + m * this.dir.x, this.pos.y + u1.y + m * this.dir.y);

			if (d < boundary.radius && Vector.sqDist(this.pos, boundary.a) > boundary.radius ** 2) {

				let p2 = new Vector(this.pos.x + u1.x - m * this.dir.x, this.pos.y + u1.y - m * this.dir.y);


				let distance1 = Vector.sqDist(this.pos, p1);
				let distance2 = Vector.sqDist(this.pos, p2);
				if (distance1 >= distance2) {
					if (!boundary.getOtherPoint)
						return p2;
					else
						return p1;
				}

			}
			else {
				return p1
			}
		}
	}		
	else {
		const x1 = boundary.a.x;
		const y1 = boundary.a.y;
		const x2 = boundary.b.x;
		const y2 = boundary.b.y;

		const x3 = this.pos.x;
		const y3 = this.pos.y;
		const x4 = this.pos.x + this.dir.x;
		const y4 = this.pos.y + this.dir.y;

		const rx = x2 - x1;
		const ry = y2 - y1;
		const sx = x4 - x3;
		const sy = y4 - y3;

		const den = (rx * sy) - (sx * ry);

		if (den === 0) {
			return; // Parallel
		}

		const cax = x3 - x1;
		const cay = y3 - y1;

		const t = ((cax * sy) - (cay * sx)) / den;
		const u = ((cax * ry) - (cay * rx)) / den;

		if (t >= 0 && t <= 1 && u >= 0) {
			return { x: x1 + t * rx, y: y1 + t * ry };
		}

		return;
	}
 
};

// particle object
function initParticle(pos, divisor) {
	if(window.walls == undefined)
		return;
	window.PARTICLE = {};
	window.PARTICLE.pos = pos;
	window.PARTICLE.rays = [];
	window.PARTICLE.baseAngles = [];
	window.PARTICLE.divisor =  divisor || 40; // the degree of approximation
	for (let a = 0; a < 360; a += window.PARTICLE.divisor) {
    	window.PARTICLE.rays.push(new Ray(window.PARTICLE.pos, degreeToRadian(a)));
    	window.PARTICLE.baseAngles.push(a);
	}
};

function particleUpdate(x, y) {
	window.PARTICLE.pos.x = x;
	window.PARTICLE.pos.y = y;
};


function radianToDegree(radian) {
	return radian * (180 / Math.PI);
}

function normalizeAngleDegrees(angle) {
	let normalized = angle % 360;
	if(normalized < 0)
		normalized += 360;
	return normalized;
}

function featureAngleRounded(angle) {
	return Math.round(normalizeAngleDegrees(angle) * 100) / 100; // precision factor for deduplicating angles, multiplying offset by this should >= 10 otherwise it will deduplicate it
}

function distanceSquared(pointA, pointB) {
	const dx = pointA.x - pointB.x;
	const dy = pointA.y - pointB.y;
	return dx * dx + dy * dy;
}

function collectFeatureAnglesForWalls(origin, walls, limit) {
	let endpoints = [];
	
	if(!origin || !walls || walls.length === 0 || limit <= 0)
		return [];
	if (walls.length === window.endpointsCache?.numberOfWalls && window.CURRENT_SCENE_DATA.id === window.endpointsCache?.sceneId) {
		endpoints = window.endpointsCache.endpoints;
	}
	else {
		for (let i = 0; i < walls.length; i++) {
			const wall = walls[i];
			if (!wall)
				continue;
			if (wall.radius !== undefined)
				continue;
			if (wall.a !== undefined)
				endpoints.push(wall.a);
			if (wall.b !== undefined)
				endpoints.push(wall.b);
		}
		window.endpointsCache = {
			endpoints,
			numberOfWalls: walls.length,
			sceneId: window.CURRENT_SCENE_DATA.id
		}
	}

	if(endpoints.length === 0)
		return [];
	endpoints.sort(function(a, b){
		return distanceSquared(a, origin) - distanceSquared(b, origin);
	});



	const angles = [];
	const seen = new Set();
	const offsetValues = [-0.1, 0, 0.1];
	let added = 0;
	for(let i = 0; i < endpoints.length && added < limit; i++){
		const endpoint = endpoints[i];
		if(endpoint === undefined)
			continue;
		const baseAngleDeg = normalizeAngleDegrees(radianToDegree(Math.atan2(endpoint.y - origin.y, endpoint.x - origin.x)));
		for(let j = 0; j < offsetValues.length && added < limit; j++){
			const normAngle = normalizeAngleDegrees(baseAngleDeg + offsetValues[j]);
			const roundedAngle = featureAngleRounded(normAngle);
			if(seen.has(roundedAngle))
				continue;
			seen.add(roundedAngle);
			angles.push(normAngle);
			added++;
		}
	}
	angles.sort(function(a, b){ return a - b; });
	return angles;
}

function buildActiveRays(particle, walls, limit, visionAngle, rotation = 0, includeMovementRays = false, lightAngle = 360) {
	if(!particle)
		return [];
	const combined = [];
	const used = new Set();
	const baseAngles = particle.baseAngles || [];
	const baseRays = particle.rays || [];
	const parsedVisionAngle = Number.parseFloat(visionAngle);
	const visionWidth = Number.isFinite(parsedVisionAngle) ? Math.max(0, Math.min(360, parsedVisionAngle)) : 360;
	const parsedRotation = Number.parseFloat(rotation);
	const centerAngle = 90 + (Number.isFinite(parsedRotation) ? parsedRotation : 0);
	const startAngle = normalizeAngleDegrees(centerAngle - visionWidth / 2);
	const isInVision = angle => visionWidth === 360 || normalizeAngleDegrees(angle - startAngle) <= visionWidth;
	for(let i = 0; i < baseRays.length; i++){
		const baseAngle = baseAngles[i] !== undefined ? baseAngles[i] : i * (particle.divisor || 1);
		const normAngle = normalizeAngleDegrees(baseAngle);
		if(!includeMovementRays && !isInVision(normAngle))
			continue;
		combined.push({ angle: normAngle, ray: baseRays[i] });
		used.add(featureAngleRounded(normAngle));
	}
	if(visionWidth < 360){
		for(const angle of [startAngle, normalizeAngleDegrees(centerAngle + visionWidth / 2)]){
			const roundedAngle = featureAngleRounded(angle);
			if(used.has(roundedAngle))
				continue;
			used.add(roundedAngle);
			combined.push({ angle, ray: new Ray(particle.pos, degreeToRadian(angle)) });
		}
	}

	const featureAngles = collectFeatureAnglesForWalls(particle.pos, walls, limit);
	if(includeMovementRays){
		for(const width of [visionWidth, lightAngle]){
			if(width >= 360) continue;
			for(const edge of [centerAngle - width / 2, centerAngle + width / 2]){
				const angle = normalizeAngleDegrees(edge);
				const rounded = featureAngleRounded(angle);
				if(used.has(rounded)) continue;
				used.add(rounded);
				combined.push({ angle, ray: new Ray(particle.pos, degreeToRadian(angle)) });
			}
		}
	}
	if(featureAngles.length > 0){
		if(particle.featureRayCache === undefined)
			particle.featureRayCache = {};
		for(let i = 0; i < featureAngles.length; i++){
			const angleDeg = featureAngles[i];
			if(!includeMovementRays && !isInVision(angleDeg))
				continue;
			const angleRounded = featureAngleRounded(angleDeg);
			if(used.has(angleRounded))
				continue;
			used.add(angleRounded);
			const ray = new Ray(particle.pos, degreeToRadian(angleDeg));
			combined.push({ angle: angleDeg, ray: ray });
		}
	}
	combined.sort(function(a, b){
		return visionWidth === 360 ? a.angle - b.angle : normalizeAngleDegrees(a.angle - startAngle) - normalizeAngleDegrees(b.angle - startAngle);
	});
	// Movement needs the full circle.
	return combined.map(function(entry){
		return includeMovementRays ? { ray: entry.ray, inVision: isInVision(entry.angle) } : entry.ray;
	});
}

function particleLook(ctx, walls, lightRadius=100000, fog=false, fogStyle, fogType=0, draw=true, islight=false, auraId=undefined, blur=0, activeRayLimit=0, wallsCache) {

	let lightPolygon = [];
	let movePolygon = [];
	let noDarknessPolygon = [];

	let canSeeDarkness = (auraId !== undefined && (window.TOKEN_OBJECTS[auraId].options.devilsight?.feet > 0 || window.TOKEN_OBJECTS[auraId].options.truesight?.feet > 0));
	let tokenElev = 0;
	if(auraId !== undefined && window.TOKEN_OBJECTS[auraId].options.elev !== undefined && window.TOKEN_OBJECTS[auraId].options.elev !== '') 
		tokenElev = parseInt(window.TOKEN_OBJECTS[auraId].options.elev)

	if(auraId !== undefined && window.TOKEN_OBJECTS[auraId].options.mapElev !== undefined)
		tokenElev += parseInt(window.TOKEN_OBJECTS[auraId].options.mapElev)

	const tokenOptions = window.TOKEN_OBJECTS[auraId]?.options;
	const parsedVisionAngle = Number.parseFloat(tokenOptions?.visionAngle);
	const visionAngle = Number.isFinite(parsedVisionAngle) ? Math.max(0, Math.min(360, parsedVisionAngle)) : 360;
	const parsedLightAngle = Number.parseFloat(tokenOptions?.lightAngle);
	const lightAngle = Number.isFinite(parsedLightAngle) ? Math.max(0, Math.min(360, parsedLightAngle)) : 360;
	const parsedRotation = Number.parseFloat(tokenOptions?.rotation);
	const facingAngle = 90 + (Number.isFinite(parsedRotation) ? parsedRotation : 0);
	const tokenObject = window.TOKEN_OBJECTS[auraId];
	// Leave a few pixels around the center visible after the one-pixel wall inset.
	const centerRadius = tokenObject ? 4 : 0;
	const visionPoints = [];
	const noDarknessPoints = [];
	const emittedLightPoints = [];
	const wallVisionPoints = [];
	const wallNoDarknessPoints = [];
	const conePoint = (point, ray, width) => {
		if(!point) return null;
		if(width === 360)
			return { x: point.x * window.CURRENT_SCENE_DATA.scale_factor, y: point.y * window.CURRENT_SCENE_DATA.scale_factor };
		const angle = radianToDegree(Math.atan2(ray.dir.y, ray.dir.x));
		const inCone = Math.abs(normalizeAngleDegrees(angle - facingAngle + 180) - 180) <= width / 2 + 1e-8;
		const distance = Math.hypot(point.x - window.PARTICLE.pos.x, point.y - window.PARTICLE.pos.y);
		const ratio = !inCone && distance > centerRadius ? centerRadius / distance : 1;
		return {
			x: (window.PARTICLE.pos.x + (point.x - window.PARTICLE.pos.x) * ratio) * window.CURRENT_SCENE_DATA.scale_factor,
			y: (window.PARTICLE.pos.y + (point.y - window.PARTICLE.pos.y) * ratio) * window.CURRENT_SCENE_DATA.scale_factor
		};
	};

	let prevClosestWall = null;
    let prevClosestPoint = null;
   	let prevClosestBarrier = null;
    let prevClosestBarrierPoint = null;
    let prevClosestNoDarkness = null;
    let prevClosestNoDarknessPoint = null;
	let closestWall = null;
	let closestBarrier = null;
	let closestNoDarknessWall = null;

	let secondClosestWall = null;
	let secondClosestBarrier = null;
	let secondClosestNoDarknessWall = null;

    const tokenIsDoor = window.TOKEN_OBJECTS[auraId]?.options?.type =='door';

	const diffNeedForTerrainWalls = 100;
    

	const activeRays = buildActiveRays(window.PARTICLE, walls, activeRayLimit, visionAngle, tokenOptions?.rotation, true, lightAngle);
	const lastRayIndex = activeRays.length - 1;
	const lastVisionRayIndex = activeRays.reduce((last, entry, index) => entry.inVision ? index : last, -1);
	const squaredRadius = lightRadius ** 2;

	const sceneId = window.CURRENT_SCENE_DATA.id;
	const scaleFactor = window.CURRENT_SCENE_DATA.scale_factor;
	const particlePosX = window.PARTICLE.pos.x;
	const particlePosY = window.PARTICLE.pos.y;
	const wallCache = wallsCache ?? buildWallCache(walls);
	

	for (let i = 0; i < activeRays.length; i++) {
	    const { ray, inVision } = activeRays[i];
	    let pt;
	    let closestLight = null;
	    let closestMove = null;
	    let recordLight = Infinity;
	    let recordMove = Infinity;
	    let closestNoDarkness = null;
	    let recordNoDarkness = Infinity;

	    let secondClosestLight = null;
	    let secondClosestMove = null;
	    let secondClosestNoDarkness = null;
	    let secondRecordLight = Infinity;
	    let secondRecordMove = Infinity;
	    let secondRecordNoDarkness = Infinity;


	    for (let j = 0; j < wallCache.length; j++) {
			const wallData = wallCache[j];
			const currWall = wallData.wall;
			
			if (auraId !== undefined && auraId === wallData.tokenId)
				continue;
	    	
			if(auraId !== undefined && (tokenElev < wallData.wallBottom || tokenElev >= wallData.wallTop))
				continue;

			pt = ray.cast(currWall);
			
			if (pt !== undefined) {
				if (wallData.isTerrainWall && closestLight && Vector.sqDist(pt, closestLight) < diffNeedForTerrainWalls) {
					continue;
				}
				let dist = squaredRadius;
				const ptx = pt.x - particlePosX;
				const pty = pt.y - particlePosY;
				const pointDistance = ptx * ptx + pty * pty;
				if (pointDistance < squaredRadius)
					dist = pointDistance;
				
				const recordLightFurtherThanNeed = Math.abs(recordLight - dist) > diffNeedForTerrainWalls;
				const recordNoDarknessFurtherThanNeed = Math.abs(recordNoDarkness - dist) > diffNeedForTerrainWalls;
				const recordMoveFurtherThanNeed = Math.abs(recordMove - dist) > diffNeedForTerrainWalls;
				

				if (dist < recordLight && wallData.blocksVision) {
				  	if(!tokenIsDoor || auraId != wallData.doorId) {
						
						if(recordLightFurtherThanNeed)
							secondRecordLight = recordLight;
				      	recordLight = dist;         
				      	
						if (dist == squaredRadius){
				          	pt = {
					          	x: particlePosX + ray.dir.x * lightRadius,
					          	y: particlePosY + ray.dir.y * lightRadius
					          }
				   		}	       
				   		if(recordLightFurtherThanNeed) 
							secondClosestLight = closestLight;
						   			
				      	closestLight = pt;

						if (dist != squaredRadius){    
				        	if(recordLightFurtherThanNeed)   
			        			secondClosestWall = closestWall;	
				          	closestWall = currWall;
				        }      
			       }
				}
				else if(dist < secondRecordLight && wallData.blocksVision && recordLightFurtherThanNeed){
					secondRecordLight = dist;       
			     	
					if (dist == squaredRadius){
			          	pt = {
				          	x: particlePosX + ray.dir.x * lightRadius,
				          	y: particlePosY + ray.dir.y * lightRadius
				          }
			   		}	           	
			   		
		      		secondClosestLight = pt;

	        		secondClosestWall = currWall;			        
				}

				if(canSeeDarkness === true && !wallData.isDarkness){
					if (dist < recordNoDarkness && wallData.blocksVision) {
				      	if(!tokenIsDoor || auraId != wallData.doorId) {
							if(recordNoDarknessFurtherThanNeed)
								secondRecordNoDarkness = recordNoDarkness;
				          	recordNoDarkness = dist;         
				          	
							if (dist == squaredRadius){
					          	pt = {
						          	x: particlePosX + ray.dir.x * lightRadius,
						          	y: particlePosY + ray.dir.y * lightRadius
						          }
				       		}	 
				       		if(recordNoDarknessFurtherThanNeed)
			       				secondClosestNoDarkness = closestNoDarkness;          	
				          	closestNoDarkness = pt;

							if (dist != squaredRadius){    	
					        	if(recordNoDarknessFurtherThanNeed)
				        			secondClosestNoDarknessWall = closestNoDarknessWall;
					          	closestNoDarknessWall = currWall;
				       	 	}      
			       		}
			   	 	}
					else if (dist < secondRecordNoDarkness && wallData.blocksVision && recordNoDarknessFurtherThanNeed) {
	   	 		      	if(!tokenIsDoor || auraId != wallData.doorId) {
	   	 					secondRecordNoDarkness = dist;       
	   	 		          	
							if (dist == squaredRadius){
	   	 			          	pt = {
	   	 				          	x: particlePosX + ray.dir.x * lightRadius,
	   	 				          	y: particlePosY + ray.dir.y * lightRadius
	   	 				          }
	   	 		       		}	 
	   	 		       		secondClosestNoDarkness = pt;          	


							if (dist != squaredRadius){    	
	   	 			        	secondClosestNoDarknessWall = currWall;
	   	 		       	 	}      
	   	 	       		}
	   	 	   	 	}
				}
				if(!wallData.isDarkness && wallData.blocksMove){


				    if(dist < recordMove){
				    	if(recordMoveFurtherThanNeed)
				    		secondRecordMove = recordMove;
				    	recordMove = dist;
						if(!tokenIsDoor || auraId != wallData.doorId) {
							if (dist == squaredRadius){
					          	pt = {
						          	x: particlePosX + ray.dir.x * lightRadius,
						          	y: particlePosY + ray.dir.y * lightRadius
						          }
					   		}
					   		if(recordMoveFurtherThanNeed)
				   				secondClosestMove = closestMove;
					   		closestMove = pt;
							if (dist != squaredRadius){
					   			if(recordMoveFurtherThanNeed)
				   					secondClosestBarrier = closestBarrier;
					          	closestBarrier = currWall;
					        }	
				    	}
				    }
				    else if(dist < secondRecordMove && recordMoveFurtherThanNeed){
				    	secondRecordMove = dist;
			    		if(!tokenIsDoor || auraId != wallData.doorId) {
							if (dist == squaredRadius){
					          	pt = {
						          	x: particlePosX + ray.dir.x * lightRadius,
						          	y: particlePosY + ray.dir.y * lightRadius
						          }
					   		}
					   		secondClosestMove = pt;
							if (dist != squaredRadius){
					   			secondClosestBarrier = currWall;
					        }	
				    	}
				    }
				}

			}

	    }	    
	   
		if (closestWall?.terrainWall == true && secondClosestLight != null && (secondClosestWall != null || secondRecordLight == squaredRadius)){
			closestLight = secondClosestLight;	
		}
		
		if (closestNoDarknessWall?.terrainWall == true && secondClosestNoDarkness != null){
			closestNoDarkness = secondClosestNoDarkness;
    	}

		if (closestBarrier?.terrainWall == true && secondClosestMove != null){
			closestMove = secondClosestMove;
	 	}

		
		if(closestLight){
			wallVisionPoints.push({ x: closestLight.x * scaleFactor, y: closestLight.y * scaleFactor });
			if(visionAngle < 360)
				visionPoints.push(conePoint(closestLight, ray, visionAngle));
			emittedLightPoints.push(conePoint(closestLight, ray, lightAngle));
		}
		if(canSeeDarkness && closestNoDarkness){
			wallNoDarknessPoints.push({ x: closestNoDarkness.x * scaleFactor, y: closestNoDarkness.y * scaleFactor });
			if(visionAngle < 360)
				noDarknessPoints.push(conePoint(closestNoDarkness, ray, visionAngle));
		}
		if(!inVision){
			closestLight = null;
			closestNoDarkness = null;
		}
		if (closestLight !== null && ((closestWall?.terrainWall && (secondClosestWall != null || secondRecordLight == squaredRadius)) || closestWall != prevClosestWall || i === lastVisionRayIndex || closestWall?.radius !== undefined)) {
			if (closestWall !== prevClosestWall && prevClosestWall !== null && prevClosestPoint !== null) {
				lightPolygon.push({ x: prevClosestPoint.x * scaleFactor, y: prevClosestPoint.y * scaleFactor })
			}
			lightPolygon.push({ x: closestLight.x * scaleFactor, y: closestLight.y * scaleFactor })
		}
		if (closestMove !== null && ((closestBarrier?.terrainWall && (secondClosestBarrier != null || secondRecordMove == squaredRadius)) || (closestBarrier !== prevClosestBarrier || i === lastRayIndex))) {
			if (closestBarrier != prevClosestBarrier && prevClosestBarrierPoint) {
				movePolygon.push({ x: prevClosestBarrierPoint.x * scaleFactor, y: prevClosestBarrierPoint.y * scaleFactor })
			}
			movePolygon.push({ x: closestMove.x * scaleFactor, y: closestMove.y * scaleFactor })
		}
		if (closestLight !== null && recordLight === squaredRadius) {
			if ( prevClosestWall !== null && prevClosestPoint !== null) {
				lightPolygon.push({ x: prevClosestPoint.x * scaleFactor, y: prevClosestPoint.y * scaleFactor })
			}
			lightPolygon.push({ x: closestLight.x * scaleFactor, y: closestLight.y * scaleFactor })
		}
		if (closestMove !== null && recordMove === squaredRadius) {
			if (prevClosestBarrier !== null && prevClosestBarrierPoint !== null) {
				movePolygon.push({ x: prevClosestBarrierPoint.x * scaleFactor, y: prevClosestBarrierPoint.y * scaleFactor })
			}
			movePolygon.push({ x: closestMove.x * scaleFactor, y: closestMove.y * scaleFactor })
		}

		if (canSeeDarkness) {
			if (closestNoDarkness !== null && ((closestNoDarknessWall?.terrainWall && (secondClosestNoDarkness != null || secondRecordNoDarkness == squaredRadius)) || (closestNoDarknessWall !== prevClosestNoDarkness || i === lastVisionRayIndex || closestNoDarknessWall?.radius !== undefined))) {
				if (closestNoDarknessWall !== prevClosestNoDarkness && prevClosestNoDarkness !== null && prevClosestNoDarknessPoint !== null) {
					noDarknessPolygon.push({ x: prevClosestNoDarknessPoint.x * scaleFactor, y: prevClosestNoDarknessPoint.y * scaleFactor })
				}
				noDarknessPolygon.push({ x: closestNoDarkness.x * scaleFactor, y: closestNoDarkness.y * scaleFactor })
			}

			if (closestNoDarkness !== null && recordNoDarkness === squaredRadius) {
				if (prevClosestNoDarkness !== null && prevClosestNoDarknessPoint !== null) {
					noDarknessPolygon.push({ x: prevClosestNoDarknessPoint.x * scaleFactor, y: prevClosestNoDarknessPoint.y * scaleFactor })
				}
				noDarknessPolygon.push({ x: closestNoDarkness.x * scaleFactor, y: closestNoDarkness.y * scaleFactor })
			}

			prevClosestNoDarknessPoint = closestNoDarkness;
			prevClosestNoDarkness = closestNoDarknessWall;
		}
		

	    



	    prevClosestPoint = closestLight;
	    prevClosestWall = closestWall;

	    prevClosestBarrierPoint = closestMove;
	    prevClosestBarrier = closestBarrier;

	   

	}
	if(visionAngle < 360){
		lightPolygon = visionPoints;
		noDarknessPolygon = noDarknessPoints;
	}
	if(draw === true){
		//used for fog and other non-light drawings only now
		if(fogType === 0){
			clearPolygon(ctx, lightPolygon);
		} else{
			clearPolygon(ctx, lightPolygon, undefined, true);
			drawPolygon(ctx, lightPolygon, fogStyle, undefined, undefined, undefined, undefined, undefined, true);
		}	
	} 	
	//inset polygon by wall width so light doesn't seep through walls or reveal doors outside of los.
	const wallWidth = window.CURRENT_SCENE_DATA.scale_factor || 1;
	window.lightPolygon = insetPolygonVertices(lightPolygon, wallWidth);
	window.emittedLightPolygon = insetPolygonVertices(emittedLightPoints, wallWidth);
	window.wallVisionPolygon = insetPolygonVertices(wallVisionPoints, wallWidth);
	window.wallNoDarknessPolygon = insetPolygonVertices(wallNoDarknessPoints, wallWidth);
	window.movePolygon = movePolygon;
	window.noDarknessPolygon = insetPolygonVertices(noDarknessPolygon, wallWidth);
};

function rectLineIntersection(x1, y1, x2, y2, rectx, rexty, rectw, recth) {

	let left = lineLine(x1, y1, x2, y2, rectx, rexty, rectx, rexty+recth);
	let right = lineLine(x1, y1, x2, y2, rectx+rectw, rexty, rectx+rectw, rexty+recth);
	

	let top = lineLine(x1, y1, x2, y2, rectx, rexty, rectx+rectw, rexty);
	let bottom = lineLine(x1, y1, x2, y2, rectx, rexty+recth, rectx+rectw, rexty+recth);

	return{
		left: left,
		right: right,
		top: top,
		bottom: bottom
	}

}


function lineLine(x1, y1, x2, y2, x3, y3, x4, y4) {

  // calculate the direction of the lines
  let uA = ((x4-x3)*(y1-y3) - (y4-y3)*(x1-x3)) / ((y4-y3)*(x2-x1) - (x4-x3)*(y2-y1));
  let uB = ((x2-x1)*(y1-y3) - (y2-y1)*(x1-x3)) / ((y4-y3)*(x2-x1) - (x4-x3)*(y2-y1));

  // if uA and uB are between 0-1, lines are colliding
  if (uA >= 0 && uA <= 1 && uB >= 0 && uB <= 1) {

    // optionally, draw a circle where the lines meet
    let intersectionX = x1 + (uA * (x2-x1));
    let intersectionY = y1 + (uA * (y2-y1));

    return {x: intersectionX, y: intersectionY};
  }
  else if(isNaN(uB) && isNaN(uB)){
  	if((x3<x1&&x3<x2&&x4<x1&&x4<x2) || (x3>x1&&x3>x2&&x4>x1&&x4>x2) || (y3<y1&&y3<y2&&y4<y1&&y4<y2) || (y3>y1&&y3>y2&&y4>y1&&y4>y2))
  		return false;
  	else if(y1==y2 && y2==y3 && y3==y4){
  		return {x: [x1, x2, x3, x4], y: y1};
  	}
  	else if(x1==x2 && x2==x3 && x3==x4){
  		return {x: x1, y: [y1, y2, y3, y4]};
  	}
  }
  return false;
}

//Checks if a pixel is in line of current line of sight
function detectInLos(x, y) {
	const ctx = window.moveOffscreenCanvasMaskContext
	const pixeldata = ctx.getImageData(Math.floor(x/window.CURRENT_SCENE_DATA.scale_factor)-1, Math.floor(y/window.CURRENT_SCENE_DATA.scale_factor)-1, 2, 2).data;

	for(let i=0; i<pixeldata.length; i+=4){
		if(pixeldata[i] <= 5)
			return false;
	}
	return true;
}
/*This is used to clip light circles, if we want to allow clipping in other drawings places we'll have to add a drawn scale similar to drawPolygon*/
function clip_circle_with_polygon(ctx, x, y, radius, color, polygon, tokenOptions) {
	ctx.save();

	ctx.beginPath();
	let adjustScale = window.CURRENT_SCENE_DATA.scale_factor;

	ctx.moveTo(polygon[0].x/adjustScale, polygon[0].y/adjustScale);
	for (let i = 1; i < polygon.length; i++) {
		const p = polygon[i];
		ctx.lineTo(p.x/adjustScale, p.y/adjustScale);
	}
	ctx.closePath();
	ctx.clip();
	if(tokenOptions.squareLight){
		drawRect(ctx, x-radius, y-radius, radius*2, radius*2, color, true, 0);
	}
	else{
		drawCircle(ctx, x, y, radius, color);
	}

	ctx.restore();
}

function redraw_light(darknessMoved = false, limitActiveRays = 0) {
	if(window.LOADING)
		return;
	const canvasWidth = getSceneMapSize().sceneWidth;
	const canvasHeight = getSceneMapSize().sceneHeight;
    if(window.rayContext == undefined){
		window.rayCanvas = document.getElementById('raycastingCanvas');
		window.rayContext = window.rayCanvas.getContext('2d');
	}


	const context = window.rayContext;
	context.clearRect(0, 0, canvasWidth, canvasHeight)

	if(canvasWidth == 0 || canvasHeight == 0 || !window.walls){
		console.warn("Draw light attempted before map load");
		return; // prevent error if redraw is called before map initialized
	}

	if(window.PARTICLE == undefined){
		initParticle(new Vector(200, 200), 1);
	}


	const offscreenCanvasMask = window.offscreenCanvasMask;
	const offscreenContext = window.offscreenCanvasMaskContext;
	offscreenContext.clearRect(0, 0, canvasWidth, canvasHeight);
	
	const moveOffscreenCanvasMaskContext = window.moveOffscreenCanvasMaskContext;

	window.lightInLosContext.clearRect(0, 0, canvasWidth, canvasHeight);

	if(window.CURRENT_SCENE_DATA.disableSceneVision == true){
		context.fillStyle = "white";
		context.fillRect(0,0,canvasWidth,canvasHeight);

		moveOffscreenCanvasMaskContext.fillStyle = "white";
		moveOffscreenCanvasMaskContext.fillRect(0,0,canvasWidth,canvasHeight);
		return;
	}

	const truesightCanvasContext = window.truesightCanvasContext;
	truesightCanvasContext.clearRect(0,0,canvasWidth,canvasHeight);


	const devilsightCanvas = window.devilsightCanvas;
	const devilsightCanvasContext = window.devilsightCanvasContext;
	devilsightCanvasContext.clearRect(0,0,canvasWidth,canvasHeight);

	
	
	if(window.walls?.length <= 4 && window.CURRENT_SCENE_DATA.darkness_filter == 0){
		moveOffscreenCanvasMaskContext.fillStyle = "white";
	}else{
		moveOffscreenCanvasMaskContext.fillStyle = "black";
	}

	moveOffscreenCanvasMaskContext.fillRect(0,0,canvasWidth,canvasHeight);

	if(window.CURRENT_SCENE_DATA.darkness_filter == 0){
		moveOffscreenCanvasMaskContext.fillStyle = "white";
	}
	const playerTokenElement = document.querySelector(`.token[data-id*='${window.PLAYER_ID}']`);
	let playerTokenId = playerTokenElement?.getAttribute('data-id');

	let selectedIds = [];
	let selectedTokens = document.querySelectorAll('#tokens .tokenselected:not(.isAoe)');
	if (selectedTokens.length > 0) {
		for (let j = 0; j < selectedTokens.length; j++) {
			let tokenId = selectedTokens[j].getAttribute('data-id');

			if (window.TOKEN_OBJECTS[tokenId].options.auraislight && (tokenId.includes(window.PLAYER_ID) || window.DM || window.TOKEN_OBJECTS[tokenId].options.share_vision == true || window.TOKEN_OBJECTS[tokenId].options.share_vision == window.myUser || (window.TOKEN_OBJECTS[tokenId].options.share_vision && is_spectator_page()) || (playerTokenId == undefined && window.TOKEN_OBJECTS[tokenId].options.itemType == 'pc')))
				selectedIds.push(tokenId)
		}
	}

	let notSelector = window.SelectedTokenVision == true && selectedIds.length > 0 ? `:not([style*="visibility: hidden"]):not([style*="display: none"])` : `:not([style*="visibility: hidden"])`;
	const lightAuraElements = document.querySelectorAll(`.light:not([style*="display: none"]) > .aura-element.islight${notSelector}`);
	let light_auras = Array.from(lightAuraElements, el => el.getAttribute('data-id')).filter(Boolean);

	if (window.SelectedTokenVision == true && selectedIds.length > 0) {
		light_auras = [...new Set(light_auras.concat(selectedIds))];
	}
	
	check_darkness_value();

	const adjustScale = (window.CURRENT_SCENE_DATA.scale_factor != undefined) ? window.CURRENT_SCENE_DATA.scale_factor : 1;

	if (window.elevContext == undefined) {
		window.elevContext = document.getElementById('elev_overlay').getContext('2d', {willReadFrequently: true});
	}
	
	let darknessBoundarys = getDarknessBoundarys();
	const tokenWalls = getVisionBlockingTokenWalls();
	const allWalls = [...walls, ...darknessBoundarys, ...tokenWalls];
	const tokenVisionAuras = document.querySelectorAll('.aura-element-container-clip [id*="vision_"]');

	if (!window.DM || window.SelectedTokenVision === true) {
		tokenVisionAuras.forEach(el => el.classList.add('notVisible'));
	}
	else if (window.DM) {
		tokenVisionAuras.forEach(el => el.classList.remove('notVisible'));
	}
	const wallsCache = buildWallCache(allWalls);
	for (let i = 0; i < light_auras.length; i++) {
		let auraId = light_auras[i];
		const tokenObject = window.TOKEN_OBJECTS[auraId];
		if(!tokenObject){
			console.warn('Token not found after finding a light aura for it. Most likely during scene change')
			return;
		}
		const auraClipContainers = document.querySelectorAll(`.aura-element-container-clip[id='${auraId}']`);

		let found = selectedIds.includes(auraId);
		let tokenHalfWidth = tokenObject.sizeWidth() / 2;
		let tokenHalfHeight = tokenObject.sizeHeight() / 2;
		let tokenPos = {
			x: (parseInt(tokenObject.options.left) + tokenHalfWidth) / window.CURRENT_SCENE_DATA.scale_factor,
			y: (parseInt(tokenObject.options.top) + tokenHalfHeight) / window.CURRENT_SCENE_DATA.scale_factor
		}
		if (tokenObject.options.type == 'door' && tokenObject.options.scaleCreated) {
			tokenPos.x = tokenPos.x / (tokenObject.options.scaleCreated / window.CURRENT_SCENE_DATA.scale_factor);
			tokenPos.y = tokenPos.y / (tokenObject.options.scaleCreated / window.CURRENT_SCENE_DATA.scale_factor);
		}
		if (window.lineOfSightPolygons === undefined) {
			window.lineOfSightPolygons = {};
		}
		const hasDevilOrTruesight = (tokenObject.options.truesight.feet > 0 || tokenObject.options.devilsight.feet > 0);
		if (window.lineOfSightPolygons[auraId] !== undefined &&
			window.lineOfSightPolygons[auraId].wallClippath !== undefined &&
			window.lineOfSightPolygons[auraId].wallVision !== undefined &&
			window.lineOfSightPolygons[auraId].x === tokenPos.x &&
			window.lineOfSightPolygons[auraId].y === tokenPos.y &&
			window.lineOfSightPolygons[auraId].numberofwalls === allWalls.length &&
			window.lineOfSightPolygons[auraId].visionType === hasDevilOrTruesight &&
			window.lineOfSightPolygons[auraId].scaleCreated === tokenObject.options.scaleCreated &&
			window.lineOfSightPolygons[auraId].elev === tokenObject.options.elev &&
			window.lineOfSightPolygons[auraId].visionAngle === tokenObject.options.visionAngle &&
			window.lineOfSightPolygons[auraId].lightAngle === tokenObject.options.lightAngle &&
			window.lineOfSightPolygons[auraId].rotation === tokenObject.options.rotation &&
			darknessMoved !== true) {

			window.lightPolygon = window.lineOfSightPolygons[auraId].polygon;
			window.emittedLightPolygon = window.lineOfSightPolygons[auraId].emittedLight;
			window.wallVisionPolygon = window.lineOfSightPolygons[auraId].wallVision;
			window.movePolygon = window.lineOfSightPolygons[auraId].move;
			window.noDarknessPolygon = window.lineOfSightPolygons[auraId].noDarkness;

			if(window.lightAuraClipPolygon?.[auraId] == undefined 
				|| window.lightAuraClipPolygon[auraId].light1.feet !== parseFloat(tokenObject.options.light1?.feet) 
				|| window.lightAuraClipPolygon[auraId].light2.feet !== parseFloat(tokenObject.options.light2?.feet)
				|| window.lightAuraClipPolygon[auraId].vision.feet !== parseFloat(tokenObject.options.vision?.feet)
				|| window.lightAuraClipPolygon[auraId].devilsight.feet !== parseFloat(tokenObject.options.devilsight?.feet)
				|| window.lightAuraClipPolygon[auraId].truesight.feet !== parseFloat(tokenObject.options.truesight?.feet)
			){
				clipped_light(auraId, window.lightPolygon, playerTokenId, canvasWidth, canvasHeight, darknessBoundarys, selectedIds.length);
			}

		}
		else {

			check_token_elev(auraId);
			particleUpdate(tokenPos.x, tokenPos.y); // moves particle
			if (!found || (window.EXPERIMENTAL_SETTINGS.dragLight == true && window.CURRENTLY_SELECTED_TOKENS.length>4)){
				limitActiveRays = 0;
			}
			particleLook(context, allWalls, 100000, undefined, undefined, undefined, false, false, auraId, undefined, limitActiveRays, wallsCache);  // if the token has moved or walls have changed look for a new vision poly. This function takes a lot of processing time - so keeping this limited is prefered.

			let visionPath = window.lightPolygon
				.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`)
				.join(', ');
			const lightPath = window.emittedLightPolygon
				.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`).join(', ');
			const wallPath = window.wallVisionPolygon.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`).join(', ');
			const wallNoDarknessPath = window.wallNoDarknessPolygon.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`).join(', ');
			
			window.lineOfSightPolygons[auraId] = {
				polygon: window.lightPolygon,
				emittedLight: window.emittedLightPolygon,
				lightClippath: lightPath,
				wallClippath: wallPath,
				wallVision: window.wallVisionPolygon,
				wallDevilsightClip: wallNoDarknessPath,
				lightAngle: tokenObject.options.lightAngle,
				move: window.movePolygon,
				noDarkness: window.noDarknessPolygon,
				x: tokenPos.x,
				y: tokenPos.y,
				numberofwalls: allWalls.length,
				clippath: visionPath,
				visionType: hasDevilOrTruesight,
				scaleCreated: tokenObject.options.scaleCreated,
				elev: tokenObject.options.elev,
				visionAngle: tokenObject.options.visionAngle,
				rotation: tokenObject.options.rotation
			}

			if (auraClipContainers.length) {
				auraClipContainers.forEach(container => {
					if (container.classList.contains('devilsight') || container.classList.contains('truesight')) return;
					container.style.clipPath = `polygon(${wallPath})`;
				});
			}

			if (window.lineOfSightPolygons[auraId] !== undefined && (tokenObject.options.devilsight?.feet > 0 || tokenObject.options.truesight?.feet > 0)) {
				let noDarknessVisionPath = window.noDarknessPolygon
					.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`)
					.join(', ');
					window.lineOfSightPolygons[auraId].devilsightClip = noDarknessVisionPath;
				if (auraClipContainers.length) {
					auraClipContainers.forEach(container => {
						if (!container.classList.contains('devilsight') && !container.classList.contains('truesight')) return;
						container.style.clipPath = `polygon(${wallNoDarknessPath})`;
					});
				}

			}

			if (window.lightAuraClipPolygon === undefined) {
				window.lightAuraClipPolygon = {};
			}
			clipped_light(auraId, window.lightPolygon, playerTokenId, canvasWidth, canvasHeight, darknessBoundarys, selectedIds.length);
		}
		if (window.lightPolygon.length < 3 || window.movePolygon.length < 3) {
			noisy_log("Vision polygon has less than 3 points. Token may just be really far outside the map and no ray ever touches a wall.");
			continue;
		}
		lightInLosContext.globalCompositeOperation='lighten';
		if (window.lightAuraClipPolygon[auraId]?.light !== undefined) {
			clip_circle_with_polygon(lightInLosContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].light2.range, window.lightAuraClipPolygon[auraId].light2.color, window.emittedLightPolygon, tokenObject.options);
			clip_circle_with_polygon(lightInLosContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].light1.range, window.lightAuraClipPolygon[auraId].light1.color, window.emittedLightPolygon, tokenObject.options);
		}
		if ((selectedIds.length === 0 && selectedTokens.length === 0) || found || (window.SelectedTokenVision !== true && !window.DM)) {

			let hideVisionWhenNoPlayerToken = (playerTokenId === undefined && !tokenObject.options.share_vision && !window.DM && tokenObject.options.itemType !== 'pc')
		

			let hideVisionWhenPlayerTokenExists = (auraId.includes(window.PLAYER_ID) !== true && window.DM !== true && tokenObject.options.share_vision !== true && tokenObject.options.share_vision != window.myUser && playerTokenId !== undefined)
			if (!hideVisionWhenNoPlayerToken && !hideVisionWhenPlayerTokenExists) {
				//when player token does not exist show vision for all pc tokens and shared vision for other tokens. Mostly used by DM's, streams and tabletop tv games.
				//when player token does exist show your own vision and shared vision.	
				auraClipContainers.forEach(container => {
					container.querySelectorAll('[id*="vision_"]').forEach(el => el.classList.remove('notVisible'));
				});
			
				drawPolygon(offscreenContext, window.lightPolygon, 'rgba(255, 255, 255, 1)', true, 0, undefined, undefined, undefined, true, true); //draw to offscreen canvas so we don't have to render every draw and use this for a mask	
				if(Number.parseFloat(tokenObject.options.visionAngle) < 360 && window.wallVisionPolygon.length >= 3){
					clip_circle_with_polygon(offscreenContext, tokenPos.x * adjustScale, tokenPos.y * adjustScale, 3 * adjustScale, '#fff', window.wallVisionPolygon, { squareLight: false });
				}
				drawPolygon(moveOffscreenCanvasMaskContext, window.movePolygon, 'rgba(255, 255, 255, 1)', true, 0, undefined, undefined, undefined, true, true); //draw to offscreen canvas so we don't have to render every draw and use this for a mask
				if(window.lightAuraClipPolygon[auraId] != undefined){
					if (window.lightAuraClipPolygon[auraId].darkvision > 0) {
						clip_circle_with_polygon(lightInLosContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].darkvision, window.lightAuraClipPolygon[auraId].vision.color, window.lightPolygon, tokenObject.options);
					}
					if (window.noDarknessPolygon?.length>1 && (window.DM !== true || window.SelectedTokenVision === true)) {	
						devilsightCanvasContext.globalCompositeOperation = "lighten";				
						if (window.lightAuraClipPolygon[auraId].devilsight > 0) {
							clip_circle_with_polygon(devilsightCanvasContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].devilsight, '#fff', window.noDarknessPolygon, tokenObject.options)
							clip_circle_with_polygon(lightInLosContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].devilsight, window.lightAuraClipPolygon[auraId].devilsight.color, window.noDarknessPolygon, tokenObject.options);
							clip_circle_with_polygon(offscreenContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].devilsight, '#fff', window.noDarknessPolygon, tokenObject.options);
						}	
						if (window.lightAuraClipPolygon[auraId].truesight > 0) {
							truesightCanvasContext.globalCompositeOperation = "lighten";
							clip_circle_with_polygon(devilsightCanvasContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].truesight, '#fff', window.noDarknessPolygon, tokenObject.options)
							clip_circle_with_polygon(truesightCanvasContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].truesight, '#fff', window.noDarknessPolygon, tokenObject.options)
							clip_circle_with_polygon(lightInLosContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].truesight, window.lightAuraClipPolygon[auraId].truesight.color, window.noDarknessPolygon, tokenObject.options);
							clip_circle_with_polygon(offscreenContext, window.lightAuraClipPolygon[auraId].middle.x, window.lightAuraClipPolygon[auraId].middle.y, window.lightAuraClipPolygon[auraId].truesight, '#fff', window.noDarknessPolygon, tokenObject.options);
						}
					}
				}
			}
		}
	}


	const tokenObjectValues = Object.values(window.TOKEN_OBJECTS);
	const aPlayerTokenExists = tokenObjectValues.some(d => d.options.id.startsWith('/profile'))
	const playerTokenWithVisionEnabled = window.TOKEN_OBJECTS[playerTokenId]?.options?.auraislight === true || (playerTokenId === undefined && tokenObjectValues.some(d => d.options.id.startsWith('/profile') && d.options.auraislight == true));
	const sharedVisionToken = tokenObjectValues.some(d => d.options.share_vision !== undefined && (d.options.share_vision === true || d.options.share_vision == window.myUser || (d.options.share_vision && is_spectator_page())) && d.options.auraislight == true);

	if (aPlayerTokenExists && playerTokenWithVisionEnabled === false && sharedVisionToken === false) {
		offscreenContext.globalCompositeOperation = "lighten";
		offscreenContext.fillStyle = "white";
		moveOffscreenCanvasMaskContext.fillStyle = "white";
		offscreenContext.fillRect(0, 0, canvasWidth, canvasHeight);
		moveOffscreenCanvasMaskContext.fillRect(0, 0, canvasWidth, canvasHeight);
	} 

	lightInLosContext.globalCompositeOperation='source-over';
	if(window.CURRENT_SCENE_DATA.darkness_filter == 0){

		offscreenContext.globalCompositeOperation='destination-over';
		offscreenContext.fillStyle = "black";
		offscreenContext.fillRect(0,0,canvasWidth,canvasHeight);

		lightInLosContext.drawImage(offscreenCanvasMask, 0, 0);
		if(window.DM !== true || window.SelectedTokenVision === true){
			draw_darkness_aoe_to_canvas(lightInLosContext);
	
			lightInLosContext.globalCompositeOperation='source-over';	
			lightInLosContext.drawImage(devilsightCanvas, 0, 0);		
		}
	}
	else {
		lightInLosContext.globalCompositeOperation='lighten';	
		lightInLosContext.drawImage($('#light_overlay')[0], 0, 0);
		
		if(window.DM !== true || window.SelectedTokenVision === true){
			draw_darkness_aoe_to_canvas(lightInLosContext);

			lightInLosContext.globalCompositeOperation='source-over';
			lightInLosContext.drawImage(devilsightCanvas, 0, 0);
		}
		
		lightInLosContext.globalCompositeOperation='destination-in';
		lightInLosContext.drawImage(offscreenCanvasMask, 0, 0);
		

		offscreenContext.globalCompositeOperation='destination-over';
		offscreenContext.fillStyle = "black";
		offscreenContext.fillRect(0,0,canvasWidth,canvasHeight);		
	}	

		
	context.drawImage(offscreenCanvasMask, 0, 0); // draw to visible canvas only once so we render this once
	
	if(gameIndexedDb !== undefined && window.CURRENT_SCENE_DATA.visionTrail == '1' && window.DM !== true){

		let exploredCanvas = document.getElementById("exploredCanvas");
		if (!exploredCanvas){
			exploredCanvas =  document.createElement("canvas")
			exploredCanvas.width = canvasWidth;
			exploredCanvas.height = canvasHeight;			
			window.exploredCanvasContext = exploredCanvas.getContext('2d');
			

			window.exploredCanvasContext.globalCompositeOperation='source-over';
			window.exploredCanvasContext.fillStyle = "black";
			window.exploredCanvasContext.fillRect(0,0,canvasWidth,canvasHeight);	
			$(exploredCanvas).attr('id', 'exploredCanvas');

			$('#outer_light_container').append(exploredCanvas)	
			gameIndexedDb.transaction(["exploredData"])
			  .objectStore(`exploredData`)
			  .get(`explore${window.gameId}${window.CURRENT_SCENE_DATA.id}`).onsuccess = (event) => {
			 	if(event?.target?.result?.exploredData){
				  	let img = new Image;

					img.onload = function(){
						requestAnimationFrame(function(){
						  window.exploredCanvasContext.drawImage(img,0,0); 
						  window.exploredCanvasContext.globalCompositeOperation='lighten';
						  window.exploredCanvasContext.drawImage(window.lightInLos, 0, 0);
						});
					};
					img.src = event.target.result.exploredData;
				}
			};		
		}
		else{
			if(window.exploredCanvasContext == undefined){
				window.exploredCanvasContext = exploredCanvas.getContext('2d');
			}
			requestAnimationFrame(function(){
				window.exploredCanvasContext.globalCompositeOperation='lighten';
				window.exploredCanvasContext.drawImage(window.lightInLos, 0, 0);
			});
			debounceStoreExplored(exploredCanvas, window.CURRENT_SCENE_DATA.id);
		}
	
	} else{
		$('#exploredCanvas').remove();
	}
	
	if(!window.DM || window.SelectedTokenVision){
		throttleTokenCheck();	
	}
	else if(Object.values(window.TOKEN_OBJECTS).some(t => t.options.tokenStyleSelect === 'roof')){
		throttleTokenCheck();
	}

	if(window.CURRENTLY_SELECTED_TOKENS.length > 0){
		debounceAudioChecks();
	}
}
function buildWallCache(walls) {
	const sceneId = window.CURRENT_SCENE_DATA.id;
	const wallCache = [];
	for (let j = 0; j < walls.length; j++) {
		const currWall = walls[j];
		let wallTop = currWall.wallTop !== undefined && currWall.wallTop !== '' ? parseInt(currWall.wallTop) : Infinity;
		let wallBottom = currWall.wallBottom !== undefined && currWall.wallBottom !== '' ? parseInt(currWall.wallBottom) : -Infinity;
		const blocksVision = ![1, 3, 6, 7, 12, 13, '1', '3', '6', '7', '12', '13'].includes(currWall.c);
		const blocksMove = ![8, 9, 10, 11, 12, 13, '8', '9', '10', '11', '12', '13'].includes(currWall.c);
		const isTerrainWall = currWall.terrainWall === true;
		const isDarkness = currWall.darkness === true;
		const doorId = currWall.b == undefined ? undefined : `${currWall.a.x}${currWall.a.y}${currWall.b.x}${currWall.b.y}${sceneId}`.replaceAll('.', '');

		wallCache.push({
			wall: currWall,
			wallTop: wallTop,
			wallBottom: wallBottom,
			blocksVision: blocksVision,
			blocksMove: blocksMove,
			isTerrainWall: isTerrainWall,
			isDarkness: isDarkness,
			doorId: doorId,
			tokenId: currWall.tokenId
		});
	}
	return wallCache;
}
function getTokenVision(tokenId, darknessMoved){
	if(window.lineOfSightPolygons[tokenId] !== undefined)
		return window.lineOfSightPolygons[tokenId];

	if(window.PARTICLE == undefined){
		initParticle(new Vector(200, 200), 1);
	}
	const darknessBoundarys = getDarknessBoundarys();
	const tokenWalls = getVisionBlockingTokenWalls();
	const allWalls = [...walls, ...darknessBoundarys, ...tokenWalls];
	
	const tokenHalfWidth = window.TOKEN_OBJECTS[tokenId].sizeWidth()/2;
	const tokenHalfHeight = window.TOKEN_OBJECTS[tokenId].sizeHeight()/2;
	let tokenPos = {
		x: (parseInt(window.TOKEN_OBJECTS[tokenId].options.left)+tokenHalfWidth)/ window.CURRENT_SCENE_DATA.scale_factor,
		y: (parseInt(window.TOKEN_OBJECTS[tokenId].options.top)+tokenHalfHeight)/ window.CURRENT_SCENE_DATA.scale_factor
	}
	if(window.TOKEN_OBJECTS[tokenId].options.type == 'door' && window.TOKEN_OBJECTS[tokenId].options.scaleCreated){
		tokenPos.x = tokenPos.x / (window.TOKEN_OBJECTS[tokenId].options.scaleCreated/ window.CURRENT_SCENE_DATA.scale_factor);
		tokenPos.y = tokenPos.y / (window.TOKEN_OBJECTS[tokenId].options.scaleCreated/ window.CURRENT_SCENE_DATA.scale_factor);
	}	
	if(window.PARTICLE == undefined){
		initParticle(new Vector(200, 200), 1);
	}
	check_token_elev(tokenId);
	particleUpdate(tokenPos.x, tokenPos.y); // moves particle
	particleLook(undefined, allWalls, 100000, undefined, undefined, undefined, false, false, tokenId);  // if the token has moved or walls have changed look for a new vision poly. This function takes a lot of processing time - so keeping this limited is prefered.
	const adjustScale = (window.CURRENT_SCENE_DATA.scale_factor != undefined) ? window.CURRENT_SCENE_DATA.scale_factor : 1;
	let visionPath = window.lightPolygon
		.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`)
		.join(', ');
	let noDarknessVisionPath = window.noDarknessPolygon
		.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`)
		.join(', ');
	window.lineOfSightPolygons[tokenId] = {
		polygon: window.lightPolygon,
		emittedLight: window.emittedLightPolygon,
		lightClippath: window.emittedLightPolygon.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`).join(', '),
		wallClippath: window.wallVisionPolygon.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`).join(', '),
		wallVision: window.wallVisionPolygon,
		wallDevilsightClip: window.wallNoDarknessPolygon.map(p => `${p.x / adjustScale}px ${p.y / adjustScale}px`).join(', '),
		lightAngle: window.TOKEN_OBJECTS[tokenId].options.lightAngle,
		move: window.movePolygon,
		noDarkness: window.noDarknessPolygon,
		x: tokenPos.x,
		y: tokenPos.y,
		numberofwalls: walls.length+darknessBoundarys.length,
		clippath: visionPath,
		devilsightClip: noDarknessVisionPath,
		visionType: window.TOKEN_OBJECTS[tokenId].options.sight,
		scaleCreated: window.TOKEN_OBJECTS[tokenId].options.scaleCreated,
		elev: window.TOKEN_OBJECTS[tokenId].options.elev,
		visionAngle: window.TOKEN_OBJECTS[tokenId].options.visionAngle,
		rotation: window.TOKEN_OBJECTS[tokenId].options.rotation
	}
	

	return window.lineOfSightPolygons[tokenId];
		
}
function rotatePoint(px, py, cx, cy, R) {
        const cosA = Math.cos(R);
        const sinA = Math.sin(R);
	return {x: cx + (px - cx) * cosA - (py - cy) * sinA,
		y: cy + (px - cx) * sinA + (py - cy) * cosA};
}
function rotatePoints(poly, cx, cy, R) {
	return poly.map(point => rotatePoint(point.x, point.y, cx, cy, R));	
}
function conePoly(startx, starty, endx, endy) {
	const L = Math.sqrt(Math.pow(endx - startx, 2) + Math.pow(endy - starty, 2));
	const T = Math.sqrt(Math.pow(L, 2) + Math.pow(L / 2, 2));
	const res = circle_intersection(startx, starty, T, endx, endy, L / 2);
	return [{x: startx/window.CURRENT_SCENE_DATA.scale_factor,
		 y: starty/window.CURRENT_SCENE_DATA.scale_factor},
		{x: res[0]/window.CURRENT_SCENE_DATA.scale_factor,
		 y: res[2]/window.CURRENT_SCENE_DATA.scale_factor},
		{x: res[1]/window.CURRENT_SCENE_DATA.scale_factor,
		 y: res[3]/window.CURRENT_SCENE_DATA.scale_factor}];
}

function getDarknessBoundarys(){
	let darknessAoes = $('[data-darkness]');
	let darknessBoundarys = [];

	for(let i = 0; i<darknessAoes.length; i++){
		const currentAoe = $(darknessAoes[i]);

		const left = parseFloat(darknessAoes[i].style.left);
		const top = parseFloat(darknessAoes[i].style.top);
		const width = parseFloat(darknessAoes[i].clientWidth);
		const height = parseFloat(darknessAoes[i].clientHeight);
		const scale = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1;
		const cX = (left + width/2);
		const cY = (top + height/2);
		const rot = parseFloat(currentAoe.css('--token-rotation')) * (Math.PI/180);

		if(currentAoe.find('.aoe-shape-circle').length>0){
			let radius = (width/2);

			let boundary = new Boundary({x: cX, y: cY});
			boundary.radius = radius;
			boundary.darkness = true;

			darknessBoundarys.push(boundary);
		}

		
		if(currentAoe.find('.aoe-shape-square').length>0 || currentAoe.find('.aoe-shape-line').length>0){
			const poly = rotatePoints([
				{x: cX-width/2, y: cY-height/2},
				{x: cX-width/2, y: cY+height/2},
				{x: cX+width/2, y: cY+height/2},
				{x: cX+width/2, y: cY-height/2}
			], cX, cY, rot);

			for(let i in poly){
				let boundary = new Boundary()
				if(i == poly.length-1){
					boundary.a = poly[i];
					boundary.b = poly[0];
				}
				else{
					boundary.a = poly[i];
					boundary.b = poly[parseInt(i)+1];
				}
				boundary.darkness = true;
				darknessBoundarys.push(boundary)
			}

			
		}
		if(currentAoe.find('.aoe-shape-cone').length>0){


			const poly = rotatePoints(conePoly(cX*scale,
						   (cY-height/2)*scale,
						   cX*scale,
						   (cY+height/2)*scale), 
			cX, cY, rot);
		
			for(let i in poly){
				let boundary = new Boundary()
				if(i == poly.length-1){
					boundary.a = poly[i];
					boundary.b = poly[0];
				}
				else{
					boundary.a = poly[i];
					boundary.b = poly[parseInt(i)+1];
				}
				boundary.darkness = true;
				darknessBoundarys.push(boundary);
			}

		}
	}
	return darknessBoundarys;
}

function draw_aoe_to_canvas(targetAoes, ctx, isDarkness = false){

	for(let i = 0; i<targetAoes.length; i++){
		let currentAoe = $(targetAoes[i]);

		let left = parseFloat(targetAoes[i].style.left);
		let top = parseFloat(targetAoes[i].style.top);
		let width = targetAoes[i].clientWidth;
		let height = targetAoes[i].clientHeight;
		let scale = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1;
		let halfGrid = window.CURRENT_SCENE_DATA.hpps/2;
		let divideScale = 1;
		let color = 'black';

		if(isDarkness == false){
			scale = 1;
			halfGrid = 0;
			divideScale = window.CURRENT_SCENE_DATA.scale_factor != undefined ? window.CURRENT_SCENE_DATA.scale_factor : 1;
			color = 'white';
		}
		if(currentAoe.find('.aoe-shape-circle').length>0){
			let centerX = (left + width/2) * scale;
			let centerY = (top + height/2) * scale;
			let radius = (width/2) * scale;
			drawCircle(ctx, centerX, centerY, radius, color)
		}
		if(currentAoe.find('.aoe-shape-square').length>0){
			width = width;
			height = height;
			let centerX = (left + width/2);
			let centerY = (top + height/2);

			let rotationRad = parseFloat(currentAoe.css('--token-rotation')) * (Math.PI/180) 

			ctx.translate(centerX, centerY);
			ctx.rotate(rotationRad);
			drawRect(ctx, -width/2*scale, -height/2*scale, width*scale, height*scale, color)
			ctx.rotate(-rotationRad);
			ctx.translate(-centerX, -centerY);
		}
		if(currentAoe.find('.aoe-shape-line').length>0){
			width = width;
			height = height;
			let centerX = (left + width/2);
			let centerY = (top + height/2);

			let rotationRad = parseFloat(currentAoe.css('--token-rotation')) * (Math.PI/180) 

			ctx.translate(centerX, centerY);
			ctx.rotate(rotationRad);
			drawRect(ctx, -width/2*scale, -height/2*scale, width*scale, height*scale, color)
			ctx.rotate(-rotationRad);
			ctx.translate(-centerX, -centerY);
		}
		if(currentAoe.find('.aoe-shape-cone').length>0){
			width = width;
			height = height;
			let centerX = (left + width/2);
			let centerY = (top + height/2);

			let rotationRad = parseFloat(currentAoe.css('--token-rotation')) * (Math.PI/180) 

			ctx.translate(centerX, centerY);
			ctx.rotate(rotationRad);
			drawCone(ctx, 0, (-height)/2*scale, 0, (height)/2*scale, color, true);
			ctx.rotate(-rotationRad);
			ctx.translate(-centerX, -centerY);
		}
	}
}

function draw_darkness_aoe_to_canvas(ctx){
	let darknessAoes = $('[data-darkness]');
	ctx.save();
	ctx.globalCompositeOperation = 'destination-out';
	ctx.globalAlpha = 1;
	ctx.filter = 'none';
	draw_aoe_to_canvas(darknessAoes, ctx, true);
	ctx.restore();
}
function clipped_light(auraId, maskPolygon, playerTokenId, canvasWidth = getSceneMapSize().sceneWidth, canvasHeight = getSceneMapSize().sceneHeight, darknessBoundarys = getDarknessBoundarys(), numberOfSharedVisionTokens = 0, tokenWalls = getVisionBlockingTokenWalls()){
	let visionColor = `rgba(0,0,0,0)`;
	let visionRange = 0;
	let devilsightColor = `rgba(0,0,0,0)`;
	let devilsightRange = 0;
	let truesightColor = `rgba(0,0,0,0)`;
	let truesightRange = 0;
	let light1Color = `rgba(0,0,0,0)`;
	let light2Color = `rgba(0,0,0,0)`;
	let light1Range = 0;
	let light2Range = 0;
	let blackLight1 = 1;
	let blackLight2 = 1;
	let blackVision = 1;
	let blackDevilsight = 1;
	let blackTruesight = 1;
	const tokenObject = window.TOKEN_OBJECTS[auraId];
	if(tokenObject !== undefined){
		if(tokenObject.options.vision !== undefined){
			if(tokenObject.options.vision.color !== undefined)
				visionColor = tokenObject.options.vision.color;

			if(tokenObject.options.vision.feet !== undefined)
				visionRange = parseFloat(tokenObject.options.vision.feet);
		}
		if(tokenObject.options.devilsight !== undefined){
			if(tokenObject.options.devilsight.color !== undefined)
				devilsightColor = tokenObject.options.devilsight.color;

			if(tokenObject.options.devilsight.feet !== undefined)
				devilsightRange = parseFloat(tokenObject.options.devilsight.feet);
		}
		if(tokenObject.options.truesight !== undefined){
			if(tokenObject.options.truesight.color !== undefined)
				truesightColor = tokenObject.options.truesight.color;

			if(tokenObject.options.truesight.feet !== undefined)
				truesightRange = parseFloat(tokenObject.options.truesight.feet);
		}
		if(tokenObject.options.light1 !== undefined){
			if(tokenObject.options.light1.color !== undefined)
				light1Color = tokenObject.options.light1.color; 
			if(tokenObject.options.light1.feet !== undefined)
				light1Range = parseFloat(tokenObject.options.light1.feet); 
		}
		if(tokenObject.options.light2 !== undefined){	
			if(tokenObject.options.light2.color !== undefined)
				light2Color = tokenObject.options.light2.color; 

			if( tokenObject.options.light2.feet !== undefined)
				light2Range = parseFloat(tokenObject.options.light2.feet);
		}
	}

	if(light1Color.match(/rgba\(0, 0, 0.*/g) !== null)
		blackLight1 = 0;

	if(light2Color.match(/rgba\(0, 0, 0.*/g) !== null)
		blackLight2 = 0;

	if(visionColor.match(/rgba\(0, 0, 0.*/g) !== null)
		blackVision = 0;

	if(devilsightColor.match(/rgba\(0, 0, 0.*/g) !== null)
		blackDevilsight = 0;

	if(truesightColor.match(/rgba\(0, 0, 0.*/g) !== null)
		blackTruesight = 0;


	const lightRadius = ((light1Range * blackLight1) + (light2Range*blackLight2)) *window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.fpsq 
	let darkvisionRadius = visionRange*window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.fpsq*blackVision;
	let devilsightRadius = devilsightRange*window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.fpsq*blackDevilsight;
	let truesightRadius = truesightRange*window.CURRENT_SCENE_DATA.hpps/window.CURRENT_SCENE_DATA.fpsq*blackTruesight;


	const selectedTokenCheck = numberOfSharedVisionTokens == 0 || (window.SelectedTokenVision !== true || window.CURRENTLY_SELECTED_TOKENS.includes(auraId) || window.CURRENTLY_SELECTED_TOKENS.length===0)

	let circleRadius = 0
	const largest = Math.max(lightRadius, darkvisionRadius, devilsightRadius, truesightRadius);
	if (selectedTokenCheck === true && (window.DM === true || tokenObject.options.share_vision === true || tokenObject.options.share_vision == window.myUser || (tokenObject.options.share_vision && is_spectator_page()) || auraId.includes(window.PLAYER_ID) || (tokenObject.options.itemType === 'pc' && playerTokenId === undefined)))
		circleRadius = largest;
	else if(lightRadius >= 0)
		circleRadius = lightRadius;
	
	darkvisionRadius += (tokenObject.options.size / 2);
	devilsightRadius += (tokenObject.options.size / 2);
	truesightRadius += (tokenObject.options.size / 2);
	let horizontalTokenMiddle = (parseInt(tokenObject.options.left) + (tokenObject.options.size / 2));
	let verticalTokenMiddle = (parseInt(tokenObject.options.top) + (tokenObject.options.size / 2));
	if(tokenObject.options.type == 'door' && tokenObject.options.scaleCreated){
		horizontalTokenMiddle /=  tokenObject.options.scaleCreated;
		verticalTokenMiddle /=  tokenObject.options.scaleCreated;
	}
	if(window.lightAuraClipPolygon[auraId] !== undefined){
		if(circleRadius === 0){
			delete window.lightAuraClipPolygon[auraId];
			return; // remove 0 range light and return
		}
		if(!window.SelectedTokenVision && window.lightAuraClipPolygon[auraId].numberOfWalls == walls.length+darknessBoundarys.length+tokenWalls.length && window.lightAuraClipPolygon[auraId].light == lightRadius && window.lightAuraClipPolygon[auraId].devilsight == devilsightRadius && window.lightAuraClipPolygon[auraId].truesight == truesightRadius && window.lightAuraClipPolygon[auraId].darkvision == darkvisionRadius && window.lightAuraClipPolygon[auraId].middle.x == horizontalTokenMiddle && window.lightAuraClipPolygon[auraId].middle.y == verticalTokenMiddle)
			return; // token settings and position have not changed - a lot of light will be stationary do not redraw checker canvas
	}
	else if(circleRadius === 0){
		return; // don't make an object for 0 range light
	}

	

	window.lightAuraClipPolygon[auraId] = {
		light: lightRadius,
		darkvision: darkvisionRadius,
		devilsight: devilsightRadius,
		truesight: truesightRadius,
		light1: {
			range: light1Range > 0 ? light1Range * window.CURRENT_SCENE_DATA.hpps / window.CURRENT_SCENE_DATA.fpsq + (tokenObject.options.size / 2) : 0,
			color: light1Color,
			feet: light1Range
		},
		light2: {
			range: light2Range > 0 ? (light1Range + light2Range) * window.CURRENT_SCENE_DATA.hpps / window.CURRENT_SCENE_DATA.fpsq + (tokenObject.options.size / 2) : 0,
			color: light2Color,
			feet: light2Range
		},
		vision: {
			range: darkvisionRadius,
			color: visionColor,
			feet: visionRange
		},
		devilsightVision: {
			range: devilsightRadius,
			color: devilsightColor,
			feet: devilsightRange
		},
		truesightVision: {
			range: darkvisionRadius,
			color: truesightColor,
			feet: truesightRange
		},
		middle: {
			x: horizontalTokenMiddle,
			y: verticalTokenMiddle
		},
		numberOfWalls: walls.length+darknessBoundarys.length+tokenWalls.length
	}


}




