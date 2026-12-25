const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const tokenSource = fs.readFileSync(path.join(__dirname, '..', 'Token.js'), 'utf8');

function extractDragHandler(source) {
    const startMarker = 'drag: function(event, ui) {';
    const start = source.indexOf(startMarker);
    assert.notEqual(start, -1, 'could not find the token drag handler in Token.js');

    const functionStart = start + 'drag: '.length;
    const distanceMarker = source.indexOf('\n\t\t\t\t\tdistance: 5,', functionStart);
    assert.notEqual(distanceMarker, -1, 'could not find the end of the token drag handler in Token.js');
    const functionEnd = source.lastIndexOf('}', distanceMarker);

    return source.slice(functionStart, functionEnd + 1);
}

function createDragHarness({ tokenObjects, selfOptions = { id: 'token-1', size: 50 }, gridSquares = 1, isAoe = false }) {
    const errors = [];
    const triggeredEvents = [];
    const drawToken = {
        options: { gridSquares, ...selfOptions },
        walkableArea: { left: 0, top: 0, right: null, bottom: null },
        sizeWidth: () => 50,
        sizeHeight: () => 50,
        isAoe: () => isAoe,
    };
    const calls = { snapped: [] };

    const sandbox = {
        window: {
            TOKEN_OBJECTS: tokenObjects,
            ZOOM: 1,
            orig_zoom: 1,
            CURRENT_SCENE_DATA: {},
            EXPERIMENTAL_SETTINGS: {},
        },
        self: drawToken,
        tok: { dataset: { id: selfOptions.id } },
        $: () => ({ trigger: (eventName) => triggeredEvents.push(eventName) }),
        showError: (error) => errors.push(error),
        should_snap_to_grid: () => false,
        snap_point_to_grid: (...args) => {
            calls.snapped.push(args);
            return { x: 10, y: 20 };
        },
        requestAnimationFrame: () => 1,
        throttleLight: () => {},
        sendTokenPositionToPeers: () => {},
        dragFrameRequest: null,
        pendingDragState: null,
    };

    const dragHandler = vm.runInNewContext(`(${extractDragHandler(tokenSource)})`, sandbox);
    return { dragHandler, drawToken, errors, triggeredEvents, calls };
}

// Regression test for issue #4354: dragging a token that was removed from the
// active scene (e.g. by a scene switch or remote delete) must not throw while
// reading `options` from the missing token.
{
    const { dragHandler, errors, triggeredEvents } = createDragHarness({ tokenObjects: {} });
    let stopped = false;
    dragHandler.call(
        { dataset: { id: 'missing-token' } },
        { stopPropagation: () => { stopped = true; } },
        { position: { left: 100, top: 100 } }
    );
    assert.equal(stopped, true, 'the drag event should still stop propagation');
    assert.deepEqual(errors, [], 'the drag handler should not report an error for a missing token');
    assert.deepEqual(triggeredEvents, [], 'the drag handler should not force a mouseup for a missing token');
}

// If the dataset id no longer matches, fall back to the Token instance's id.
{
    const token = { options: { gridSquares: 1 }, isAoe: () => false };
    const { dragHandler, errors, calls } = createDragHarness({
        tokenObjects: { 'token-1': token },
        selfOptions: { id: 'token-1' },
        gridSquares: 1,
    });
    dragHandler.call(
        { dataset: { id: 'stale-token-id' } },
        { stopPropagation: () => {} },
        { position: { left: 100, top: 100 } }
    );
    assert.deepEqual(errors, []);
    assert.equal(calls.snapped.length, 1);
    assert.equal(calls.snapped[0][3], false, 'a 1-square token is not tiny');
}

// Normal drag still consults the token object in TOKEN_OBJECTS.
{
    const token = { options: { gridSquares: 0.5 }, isAoe: () => false };
    const { dragHandler, errors, calls } = createDragHarness({
        tokenObjects: { 'token-1': token },
        selfOptions: { id: 'token-1' },
        gridSquares: 1,
    });
    dragHandler.call(
        { dataset: { id: 'token-1' } },
        { stopPropagation: () => {} },
        { position: { left: 100, top: 100 } }
    );
    assert.deepEqual(errors, []);
    assert.equal(calls.snapped.length, 1);
    assert.equal(calls.snapped[0][3], true, 'a 0.5-square token is tiny');
}

console.log('token drag missing-token regression tests passed');
