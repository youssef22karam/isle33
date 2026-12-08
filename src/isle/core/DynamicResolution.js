// Dynamic resolution: holds a frame rate by trading the internal render height for it.
//
// Each Quality tier draws the frame at a fixed height (720 / 1080 / 1440 lines; the page stretches it over the
// screen). With this switch ON that height is the MOST the frame is drawn at: when frames take longer than the
// target allows, the height comes down — as far as it takes and no further, never under half the tier's — and
// when there is room again it goes back up. OFF (the default) the frame is always drawn at the tier's height.
//
// How it decides. Frame times are averaged over windows of about 0.7 s. A single long frame — a floating-origin
// refill, a tab coming back — is a hitch, not the frame rate, and is left out.
//   too slow    the window's average is over the target: the height goes down by the square root of the
//               overshoot (a frame's cost follows its pixel count, which goes with the square of the height),
//               4 % to 20 % at a time
//   too fast    clearly under the target's frame time for two windows running: up by the same rule, 10 % at most
//   on target   nothing — but a display locked to 60 Hz shows "30 frames a second" for anything between 17 and
//               33 ms of work, so room to spare cannot be seen from here. After a few steady seconds the height
//               is tried one step higher; if that costs the frame rate it is taken back, and the next try waits
//               twice as long (a try that holds halves the wait again).
// A change of height rebuilds the frame's render targets, so heights are snapped to steps of 1/24 of the tier's
// and the first frames after a change are not counted.
const KEY = 'tidewater-islands-dynres';
const MIN_SCALE = 0.5; // never under half the tier's height
const STEP = 1 / 24; // of the tier's height (30 lines at 720): a change is worth making, and is not made every frame
const WINDOW_MS = 700; // how long frames are averaged before the height is judged
const MIN_FRAMES = 8;
const SETTLE_FRAMES = 6; // not counted after a change of height
const HITCH_MS = 220; // a frame this long is a hitch
const PROBE_FIRST = 6, PROBE_MAX = 80; // windows on target before a step up is tried: at first, at most
const clamp = ( x, a, b ) => Math.min( b, Math.max( a, x ) );

export class DynamicResolution {

	// base: the tier's render height (px). target: frames a second to hold. apply( height ): sets the render
	// height. onChange( height ): told after every change (for the read-out).
	constructor( { base, target = 30, apply, onChange = null } ) {

		this.base = base;
		this.target = target;
		this.apply = apply;
		this.onChange = onChange;
		this.enabled = false;
		this.scale = 1;
		this.height = base;
		this._probeWait = PROBE_FIRST;
		this._clear();

	}

	_clear() {

		this._sum = 0;
		this._n = 0;
		this._settle = SETTLE_FRAMES;
		this._calm = 0;
		this._tried = false;

	}

	_snap( scale ) {

		const q = Math.max( 8, Math.round( this.base * STEP ) );
		return clamp( Math.round( this.base * scale / q ) * q, Math.round( this.base * MIN_SCALE ), this.base );

	}

	// true when the height changed
	_set( scale ) {

		this.scale = clamp( scale, MIN_SCALE, 1 );
		const height = this.enabled ? this._snap( this.scale ) : this.base;
		if ( height === this.height ) return false;
		this.height = height;
		this._sum = 0;
		this._n = 0;
		this._settle = SETTLE_FRAMES;
		this.apply( height );
		if ( this.onChange ) this.onChange( height );
		return true;

	}

	setEnabled( on ) {

		on = !! on;
		if ( on === this.enabled ) return;
		this.enabled = on;
		this._probeWait = PROBE_FIRST;
		this._clear();
		// on: starts from the tier's height and finds its way down; off: back to the tier's height
		if ( ! this._set( 1 ) && this.onChange ) this.onChange( this.height );

	}

	// the Quality tier changed: its height is the new ceiling
	setBase( base ) {

		this.base = base;
		this.height = - 1;
		this._probeWait = PROBE_FIRST;
		this._clear();
		this._set( 1 );

	}

	// Once a frame, with the real time since the last one (ms). busy: the frame rate means nothing just now
	// (the world is loading or being refilled).
	update( frameMs, busy = false ) {

		if ( ! this.enabled || busy || ! ( frameMs > 0 ) || frameMs > HITCH_MS ) return;
		if ( this._settle > 0 ) { this._settle --; return; }
		this._sum += frameMs;
		this._n ++;
		if ( this._sum < WINDOW_MS || this._n < MIN_FRAMES ) return;
		const avg = this._sum / this._n, want = 1000 / this.target;
		this._sum = 0;
		this._n = 0;
		if ( avg > want * 1.07 ) {

			// too slow (and if a step up was just tried, it was one too many: wait longer before the next)
			if ( this._tried ) this._probeWait = Math.min( this._probeWait * 2, PROBE_MAX );
			this._tried = false;
			this._calm = 0;
			this._set( this.scale * clamp( Math.sqrt( want / avg ), 0.8, 0.96 ) );
			return;

		}
		if ( this.height >= this.base ) {

			this._calm = 0;
			this._tried = false;
			this.scale = 1;
			return;

		}
		this._calm ++;
		// (the step up held)
		if ( this._tried && this._calm >= 3 ) { this._tried = false; this._probeWait = Math.max( PROBE_FIRST, this._probeWait >> 1 ); }
		const fast = avg < want * 0.9;
		if ( ( fast && this._calm >= 2 ) || this._calm >= this._probeWait ) {

			const at = this.height / this.base;
			this._tried = ! fast;
			this._calm = 0;
			this._set( fast ? Math.max( at + STEP, at * Math.min( 1.1, Math.sqrt( want * 0.94 / avg ) ) ) : at + STEP );

		}

	}

}

// the saved choice: off unless it was switched on
export function loadDynamicResolution() {

	try { return window.localStorage.getItem( KEY ) === '1'; } catch ( e ) { return false; }

}

export function saveDynamicResolution( on ) {

	try { window.localStorage.setItem( KEY, on ? '1' : '0' ); } catch ( e ) { /* private mode: the choice lasts the visit */ }

}
