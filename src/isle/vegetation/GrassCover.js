// GrassCover.js — the sward, as painted tufts.
//
// What it replaced: up to 102 000 multi-segment clumps (15 and 9 triangles each, ~1.2 million triangles
// on the high tier) with a per-vertex noise wind and their own two materials. Now a tuft is a few pointed
// slivers — 13 triangles near the eye, 3 broad ones beyond — set sparser, the way an illustrator dabs
// grass over a wash of green: the terrain's own meadow tone is the lawn, the tufts are the brushwork on it.
// They are drawn by the same material as every other plant (vegetation/WatercolorMaterial.js), so the
// whole of the island's vegetation is one pipeline; the worst case here is ~190 000 triangles on the high
// tier and ~55 000 on the light one.
//
// WHERE grass grows (meadow, dune sea-oats, forest-edge turf, flowering plumes, bog tussocks; not on rock,
// loose sand or steep ground) is unchanged: _sampleWindow / _sampleTuft below are the island's own rules.
// Each tuft takes its colour once, on the CPU, from the same patchwork the meadow is painted with.
import { Mesh } from '../engine/index.js';
import { G } from '../core/Globals.js';
import { LAYERS } from '../core/SceneRenderer.js';
import { buildGrassTuft } from './WatercolorGeometry.js';
import { getWatercolorKit, createInstancedFlora, FLORA_RECORD } from './WatercolorMaterial.js';

const GRASS_CELL = 12; // metres per streaming grass cell
const GRASS_REC = FLORA_RECORD; // the flora's instance record: root + scaleY, quaternion, tint + scaleXZ
const TAU = Math.PI * 2;

const sstep = ( a, b, x ) => {

	const t = Math.min( 1, Math.max( 0, ( x - a ) / ( b - a ) ) );
	return t * t * ( 3 - 2 * t );

};

function hashGrid( ix, iz, salt ) {

	let r = ( Math.imul( ix | 0, 668265261 ) ^ Math.imul( iz | 0, 374761393 ) ^ Math.imul( salt | 0, 625341585 ) ) >>> 0;
	r = Math.imul( r ^ ( r >>> 15 ), 2246822507 );
	r = Math.imul( r ^ ( r >>> 13 ), 3266489909 );
	return ( ( r ^ ( r >>> 16 ) ) >>> 0 ) / 4294967296;

}

function vnoise2( x, z, salt = 7 ) {

	const ix = Math.floor( x ), iz = Math.floor( z );
	let fx = x - ix, fz = z - iz;
	fx = fx * fx * ( 3 - 2 * fx );
	fz = fz * fz * ( 3 - 2 * fz );
	const a = hashGrid( ix, iz, salt );
	const b = hashGrid( ix + 1, iz, salt );
	const c = hashGrid( ix, iz + 1, salt );
	const d = hashGrid( ix + 1, iz + 1, salt );
	return ( a + ( b - a ) * fx ) * ( 1 - fz ) + ( c + ( d - c ) * fx ) * fz;

}

// Spacing of the tufts (m), reach of the near / far tufts (m), and their instance capacities.
const TIERS = {
	high: { nearSpacing: 0.7, farSpacing: 1.45, nearRadius: 40, farRadius: 120, nearCap: 17000, farCap: 24000 },
	balanced: { nearSpacing: 0.8, farSpacing: 1.65, nearRadius: 34, farRadius: 100, nearCap: 10500, farCap: 15000 },
	light: { nearSpacing: 0.95, farSpacing: 2.0, nearRadius: 24, farRadius: 70, nearCap: 4200, farCap: 6500 },
};

// the sward's palette (sRGB as picked, stored linear): a tuft is tinted once, where it is planted
const lin = ( r, g, b ) => [ r, g, b ].map( ( c ) => ( c <= 0.04045 ? c / 12.92 : Math.pow( ( c + 0.055 ) / 1.055, 2.4 ) ) );
const PAL = {
	meadowA: lin( 0.2, 0.33, 0.085 ), meadowB: lin( 0.36, 0.44, 0.14 ), warm: lin( 0.5, 0.47, 0.2 ),
	duneA: lin( 0.42, 0.42, 0.21 ), duneB: lin( 0.58, 0.53, 0.3 ),
	lushA: lin( 0.12, 0.28, 0.08 ), lushB: lin( 0.22, 0.4, 0.12 ),
	plume: lin( 0.56, 0.5, 0.24 ),
	swampA: lin( 0.15, 0.22, 0.08 ), swampB: lin( 0.3, 0.29, 0.12 ),
};
// height of a tuft by kind: 0 meadow, 1 dune sea-oats, 2 forest-edge turf, 3 flowering plume, 4 bog tussock
const KIND_HEIGHT = [ 1, 1.44, 1.08, 1.52, 1.34 ];
const BLADE_H = 0.62;

export class GrassCover {

	constructor( { scene, data, terrainGPU, quality = 'balanced' } ) {

		this.scene = scene;
		this.data = data;
		this.tier = TIERS[ quality ] || TIERS.balanced;
		// the one material (and its wind / eye uniforms) shared with the flora
		this.kit = getWatercolorKit( terrainGPU );

		const t = this.tier;
		const layer = ( name, lod, cap, band ) => {

			const built = createInstancedFlora( buildGrassTuft( lod ), cap );
			const mesh = new Mesh( built.geometry, this.kit.material );
			mesh.name = name;
			mesh.frustumCulled = false;
			mesh.castShadow = false;
			mesh.receiveShadow = true;
			mesh.staticVelocity = true;
			mesh.visible = false;
			// [ lodIn, lodOut, outBand, inBand ]: see WatercolorMaterial.js
			mesh.drawParams = band;
			mesh.layers.set( LAYERS.OPAQUE );
			scene.add( mesh );
			return { ...built, mesh, n: 0 };

		};
		// near tufts shrink away toward nearRadius while the broad far tufts grow in under them
		this.nearLayer = layer( 'grassCoverNear', 0, t.nearCap, [ 0, t.nearRadius, t.nearRadius * 0.3, 0 ] );
		this.farLayer = layer( 'grassCoverFar', 1, t.farCap, [ t.nearRadius * 0.74, t.farRadius, t.farRadius * 0.3, t.nearRadius * 0.26 ] );

		this.cells = new Map();
		this.queue = [];
		this._ccx = NaN;
		this._ccz = NaN;
		this._ox = NaN;
		this._oz = NaN;
		this._dirty = true;
		this._tick = 0;

	}

	// One tuft as an instance record. rec: [ x, y, z, scale, yaw 0..1, tint 0..1, kind, phase 0..1 ] in the cell.
	_emit( out, rec, vx0, vz0 ) {

		const rx = rec[ 0 ], rz = rec[ 2 ], scale = rec[ 3 ], j3 = rec[ 5 ], kind = rec[ 6 ], j4 = rec[ 7 ];
		const vx = vx0 + rx, vz = vz0 + rz;
		// the same slow patchwork over the meadow that the ground is washed with
		const tone = sstep( 0.18, 0.78, 0.58 * vnoise2( vx * 0.015, vz * 0.015, 31 ) + 0.22 * vnoise2( vx * 0.052 + 11.7, vz * 0.052 - 6.3, 37 ) + 0.2 * j3 );
		let a, b, k;
		if ( kind === 1 ) { a = PAL.duneA; b = PAL.duneB; k = j3; }
		else if ( kind === 2 ) { a = PAL.lushA; b = PAL.lushB; k = j3; }
		else if ( kind === 4 ) { a = PAL.swampA; b = PAL.swampB; k = j3; }
		else if ( kind === 3 ) { a = PAL.meadowB; b = PAL.plume; k = 0.6 + 0.4 * j3; }
		else {

			a = PAL.meadowA; b = PAL.meadowB; k = tone;
			// sun-bleached drifts
			const warm = sstep( 0.54, 0.88, 0.72 * vnoise2( vx * 0.01 + 9.1, vz * 0.01 + 4.7, 41 ) + 0.28 * j3 );
			if ( warm > 0 ) { b = [ b[ 0 ] + ( PAL.warm[ 0 ] - b[ 0 ] ) * warm * 0.6, b[ 1 ] + ( PAL.warm[ 1 ] - b[ 1 ] ) * warm * 0.6, b[ 2 ] + ( PAL.warm[ 2 ] - b[ 2 ] ) * warm * 0.6 ]; }

		}
		const pig = 0.88 + 0.24 * j4;
		const yaw = rec[ 4 ] * TAU;
		out.push(
			rx, rec[ 1 ], rz, BLADE_H * scale * KIND_HEIGHT[ kind ] || BLADE_H * scale,
			0, Math.sin( yaw * 0.5 ), 0, Math.cos( yaw * 0.5 ),
			( a[ 0 ] + ( b[ 0 ] - a[ 0 ] ) * k ) * pig, ( a[ 1 ] + ( b[ 1 ] - a[ 1 ] ) * k ) * pig, ( a[ 2 ] + ( b[ 2 ] - a[ 2 ] ) * k ) * pig,
			0.85 + 0.5 * j4,
		);

	}

	_sampleWindow( lx, lz ) {

		const d = this.data;
		const fx = ( lx - d.origin ) / d.texel;
		const fz = ( lz - d.origin ) / d.texel;
		const i = Math.floor( fx ), j = Math.floor( fz );
		if ( i < 1 || j < 1 || i >= d.res - 1 || j >= d.res - 1 ) return null;
		const k = j * d.res + i;
		const h = d.heightAt( lx, lz );
		if ( h < 0.14 ) return null;

		const body = d.fBody[ k ];
		if ( body >= 2 && h < 0.18 ) return null;
		if ( d.fWet[ k ] > 0 && h < 0.16 ) return null;

		const rock = d.rock[ k ];
		if ( rock > 0.62 ) return null;

		const inv2t = 1 / ( 2 * d.texel );
		const gx = ( d.heights[ k + 1 ] - d.heights[ k - 1 ] ) * inv2t;
		const gz = ( d.heights[ k + d.res ] - d.heights[ k - d.res ] ) * inv2t;
		const slope = Math.hypot( gx, gz );
		if ( slope > 0.95 ) return null;

		return {
			h,
			slope,
			rock,
			sand: d.sand[ k ] / 255,
			gully: d.gully[ k ] / 255,
			fresh: d.fFresh[ k ],
			swamp: d.fSwamp[ k ],
			seaDist: d.fSeaDist ? d.fSeaDist[ k ] : 200,
		};

	}

	_sampleTuft( rx, rz, ox, oz, vx0, vz0, gxIdx, gzIdx ) {

		const s = this._sampleWindow( ox + rx, oz + rz );
		if ( ! s ) return null;

		const vx = vx0 + rx, vz = vz0 + rz;
		const j1 = hashGrid( gxIdx, gzIdx, 3 );
		const j2 = hashGrid( gxIdx, gzIdx, 4 );
		const j3 = hashGrid( gxIdx, gzIdx, 5 );
		const j4 = hashGrid( gxIdx, gzIdx, 6 );

		const rockFade = 1 - sstep( 0.3, 0.62, s.rock );
		const slopeFade = 1 - sstep( 0.55, 0.95, s.slope );
		const greenCover = ( 1 - sstep( 0.20, 0.58, s.sand + ( j1 - 0.5 ) * 0.14 ) ) * rockFade * slopeFade;
		const moisture = Math.max( s.fresh, s.swamp );

		let scale = 0;
		let kind = 0;

		if ( greenCover > 0.04 ) {

			// Sweeping natural meadow variation: soft low patches + lush tall drifting swaths
			const clumping = 0.68 + 0.56 * vnoise2( vx * 0.048, vz * 0.048, 17 ) + 0.20 * vnoise2( vx * 0.19, vz * 0.19, 23 );
			const bankRamp = moisture > 0.15 ? sstep( 0.14, 0.58, s.h ) * 0.88 + 0.26 : sstep( 0.45, 2.2, s.h );
			scale = sstep( 0.04, 0.40, greenCover ) * ( 0.64 + 0.64 * j1 ) * clumping * Math.min( 1.22, bankRamp );

			if ( s.swamp > 0.26 && s.h < 3.4 ) {

				kind = 4; // dark mossy dread-swamp bog tussock grass on hummocks & wetland rims
				scale *= 0.92;

			} else if ( ( s.fresh > 0.22 && s.h < 4.5 ) || ( s.seaDist < 110 && s.h > 1.8 && s.h < 18 ) ) {

				kind = 2; // velvety deep emerald riparian & dense beach-forest understory grass

			} else if ( j4 > 0.915 && greenCover > 0.52 ) {

				kind = 3; // tall sunlit golden panicum flowering meadow plumes

			}

		} else if ( s.sand > 0.18 && s.sand < 0.80 && s.h > 1.15 && rockFade > 0.3 && s.swamp < 0.1 && j4 < 0.24 * ( 1 - Math.abs( s.sand - 0.46 ) * 1.95 ) ) {

			// Wind-swept golden coastal dune sea-oats & marram grass tufting along upper beach berms
			kind = 1;
			scale = ( 0.72 + 0.62 * j1 ) * slopeFade;

		} else {

			return null;

		}

		if ( scale < 0.12 ) return null;
		return [ rx, s.h - 0.04 - s.slope * 0.07, rz, scale, j2, j3, kind, j4 ];

	}

	_generateCell( cx, cz ) {

		const d = this.data, t = this.tier;
		const ox = cx * GRASS_CELL - d.offsetX;
		const oz = cz * GRASS_CELL - d.offsetZ;

		if ( ox + GRASS_CELL < d.origin + 4 || oz + GRASS_CELL < d.origin + 4 || ox > - d.origin - 4 || oz > - d.origin - 4 ) {

			return null;

		}
		let hasLand = false;
		for ( let j = 0; j <= 2 && ! hasLand; j ++ ) {

			for ( let i = 0; i <= 2; i ++ ) {

				if ( d.heightAt( ox + i * ( GRASS_CELL * 0.5 ), oz + j * ( GRASS_CELL * 0.5 ) ) > 0.14 ) {

					hasLand = true;
					break;

				}

			}

		}
		if ( ! hasLand ) return { empty: true };

		const vx0 = cx * GRASS_CELL, vz0 = cz * GRASS_CELL;
		const nearOut = [];
		const farOut = [];

		// Near dense grid
		const nNear = Math.max( 1, Math.round( GRASS_CELL / t.nearSpacing ) );
		const stepNear = GRASS_CELL / nNear;
		for ( let j = 0; j < nNear; j ++ ) {

			const gz = cz * nNear + j;
			for ( let i = 0; i < nNear; i ++ ) {

				const gx = cx * nNear + i;
				const rx = ( i + hashGrid( gx, gz, 1 ) ) * stepNear;
				const rz = ( j + hashGrid( gx, gz, 2 ) ) * stepNear;
				const rec = this._sampleTuft( rx, rz, ox, oz, vx0, vz0, gx, gz );
				if ( rec ) this._emit( nearOut, rec, vx0, vz0 );

			}

		}

		// Far lightweight grid
		const nFar = Math.max( 1, Math.round( GRASS_CELL / t.farSpacing ) );
		const stepFar = GRASS_CELL / nFar;
		for ( let j = 0; j < nFar; j ++ ) {

			const gz = cz * nFar + j + 90000;
			for ( let i = 0; i < nFar; i ++ ) {

				const gx = cx * nFar + i + 90000;
				const rx = ( i + hashGrid( gx, gz, 1 ) ) * stepFar;
				const rz = ( j + hashGrid( gx, gz, 2 ) ) * stepFar;
				const rec = this._sampleTuft( rx, rz, ox, oz, vx0, vz0, gx, gz );
				if ( rec ) this._emit( farOut, rec, vx0, vz0 );

			}

		}

		if ( ! nearOut.length && ! farOut.length ) return { empty: true };
		return {
			empty: false,
			near: nearOut.length ? new Float32Array( nearOut ) : null,
			far: farOut.length ? new Float32Array( farOut ) : null,
		};

	}

	_put( layer, src, bx, bz ) {

		if ( ! src ) return true;
		const count = src.length / GRASS_REC;
		if ( layer.n + count > layer.capacity ) return false;
		const dst = layer.data;
		const base = layer.n * GRASS_REC;
		dst.set( src, base );
		for ( let i = 0; i < count; i ++ ) {

			dst[ base + i * GRASS_REC ] += bx;
			dst[ base + i * GRASS_REC + 2 ] += bz;

		}
		layer.n += count;
		return true;

	}

	_upload( layer ) {

		layer.geometry.instanceCount = layer.n;
		layer.mesh.visible = layer.n > 0;
		if ( layer.n === 0 ) return;
		if ( Array.isArray( layer.buffer.updateRanges ) ) {

			layer.buffer.updateRanges.length = 0;
			layer.buffer.updateRanges.push( { start: 0, count: layer.n * GRASS_REC } );

		}
		layer.buffer.needsUpdate = true;

	}

	_rebuild( vx, vz ) {

		this._dirty = false;
		const d = this.data, t = this.tier;
		this.nearLayer.n = 0;
		this.farLayer.n = 0;

		const n = Math.ceil( ( t.farRadius + GRASS_CELL ) / GRASS_CELL );
		const active = [];
		for ( let dz = - n; dz <= n; dz ++ ) {

			for ( let dx = - n; dx <= n; dx ++ ) {

				const cx = this._ccx + dx, cz = this._ccz + dz;
				const cell = this.cells.get( cx + ',' + cz );
				if ( ! cell || cell.empty ) continue;
				const dist = Math.hypot( ( cx + 0.5 ) * GRASS_CELL - vx, ( cz + 0.5 ) * GRASS_CELL - vz );
				if ( dist > t.farRadius + GRASS_CELL * 0.75 ) continue;
				active.push( { cell, dist, bx: cx * GRASS_CELL - d.offsetX, bz: cz * GRASS_CELL - d.offsetZ } );

			}

		}
		active.sort( ( a, b ) => a.dist - b.dist );

		const nearCutoff = t.nearRadius + GRASS_CELL * 0.8;
		const farStart = t.nearRadius * 0.7 - GRASS_CELL * 0.75;

		for ( const c of active ) {

			if ( c.dist <= nearCutoff && c.cell.near ) {

				this._put( this.nearLayer, c.cell.near, c.bx, c.bz );

			}
			if ( c.dist >= farStart && c.cell.far ) {

				this._put( this.farLayer, c.cell.far, c.bx, c.bz );

			}

		}

		this._upload( this.nearLayer );
		this._upload( this.farLayer );

	}

	warm( cameraPos, budgetMs = 110 ) {

		this.update( 0, { position: cameraPos }, false, budgetMs );

	}

	update( dt, camera, shifting = false, budgetMs = 1.6 ) {

		this.kit.update( dt, camera, this.data );

		if ( shifting ) return;

		const groundH = Math.max( 0, this.data.heightAt( camera.position.x, camera.position.z ) );
		if ( G.cameraUnderwater.value > 0.5 || camera.position.y - groundH > this.tier.farRadius + 30 ) {

			this.nearLayer.mesh.visible = false;
			this.farLayer.mesh.visible = false;
			return;

		}

		const d = this.data, t = this.tier;
		const vx = camera.position.x + d.offsetX;
		const vz = camera.position.z + d.offsetZ;
		const ccx = Math.floor( vx / GRASS_CELL );
		const ccz = Math.floor( vz / GRASS_CELL );
		const offsetMoved = d.offsetX !== this._ox || d.offsetZ !== this._oz;

		if ( ccx !== this._ccx || ccz !== this._ccz || offsetMoved ) {

			this._ccx = ccx;
			this._ccz = ccz;
			this._ox = d.offsetX;
			this._oz = d.offsetZ;
			this._dirty = true;

			const n = Math.ceil( ( t.farRadius + GRASS_CELL ) / GRASS_CELL );
			this.queue.length = 0;
			for ( let dz = - n; dz <= n; dz ++ ) {

				for ( let dx = - n; dx <= n; dx ++ ) {

					if ( Math.hypot( dx, dz ) * GRASS_CELL > t.farRadius + GRASS_CELL ) continue;
					const key = ( ccx + dx ) + ',' + ( ccz + dz );
					if ( ! this.cells.has( key ) ) this.queue.push( [ ccx + dx, ccz + dz, dx * dx + dz * dz ] );

				}

			}
			this.queue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );

			if ( this.cells.size > 1100 ) {

				for ( const key of this.cells.keys() ) {

					const [ x, z ] = key.split( ',' ).map( Number );
					if ( Math.abs( x - ccx ) > n + 5 || Math.abs( z - ccz ) > n + 5 ) this.cells.delete( key );

				}

			}

		}

		const t0 = performance.now();
		while ( this.queue.length && performance.now() - t0 < budgetMs ) {

			const [ cx, cz ] = this.queue.shift();
			const cell = this._generateCell( cx, cz );
			if ( cell ) {

				this.cells.set( cx + ',' + cz, cell );
				if ( ! cell.empty ) this._dirty = true;

			}

		}

		this._tick = ( this._tick + 1 ) & 3;
		if ( this._dirty && ( ! this.queue.length || this._tick === 1 || offsetMoved ) ) {

			this._rebuild( vx, vz );

		} else {

			this.nearLayer.mesh.visible = this.nearLayer.n > 0;
			this.farLayer.mesh.visible = this.farLayer.n > 0;

		}

	}

}
