// FloraUtil.js — the two engine-free helpers the plants share: the seeded generator every model and every
// scatter cell draws from, and the lean of a tree toward the nearest inland water (trunks reach out over a bank).
export function mulberry32( seed ) {

	let e = seed >>> 0;
	return function () {

		e = ( e + 1831565813 ) >>> 0;
		let t = e;
		t = Math.imul( t ^ ( t >>> 15 ), t | 1 );
		t ^= t + Math.imul( t ^ ( t >>> 7 ), t | 61 );
		return ( ( t ^ ( t >>> 14 ) ) >>> 0 ) / 4294967296;

	};

}


const _bankFields = new WeakMap();

function bankField( world ) {

	let d = _bankFields.get( world );
	if ( d ) return d;
	const { N, cell, wet, h, inl } = world;
	d = new Float32Array( N * N ).fill( 1e9 );
	for ( let k = 0; k < N * N; k ++ ) {

		if ( wet[ k ] === 1 && h[ k ] < - 0.12 && inl[ k ] > 0.5 ) d[ k ] = 0;

	}
	const a = cell;
	const b = cell * Math.SQRT2;
	for ( let z = 1; z < N - 1; z ++ ) {

		for ( let x = 1; x < N - 1; x ++ ) {

			const k = z * N + x;
			d[ k ] = Math.min( d[ k ], d[ k - 1 ] + a, d[ k - N ] + a, d[ k - N - 1 ] + b, d[ k - N + 1 ] + b );

		}

	}
	for ( let z = N - 2; z > 0; z -- ) {

		for ( let x = N - 2; x > 0; x -- ) {

			const k = z * N + x;
			d[ k ] = Math.min( d[ k ], d[ k + 1 ] + a, d[ k + N ] + a, d[ k + N + 1 ] + b, d[ k + N - 1 ] + b );

		}

	}
	_bankFields.set( world, d );
	return d;

}

function sampleBankDist( world, d, x, z ) {

	const N = world.N;
	const fx = ( x + world.half ) / world.cell - 0.5;
	const fz = ( z + world.half ) / world.cell - 0.5;
	const x0 = Math.max( 0, Math.min( N - 2, Math.floor( fx ) ) );
	const z0 = Math.max( 0, Math.min( N - 2, Math.floor( fz ) ) );
	const u = Math.max( 0, Math.min( 1, fx - x0 ) );
	const v = Math.max( 0, Math.min( 1, fz - z0 ) );
	const k = z0 * N + x0;
	const p = Math.min( d[ k ], 400 ) + ( Math.min( d[ k + 1 ], 400 ) - Math.min( d[ k ], 400 ) ) * u;
	const q = Math.min( d[ k + N ], 400 ) + ( Math.min( d[ k + N + 1 ], 400 ) - Math.min( d[ k + N ], 400 ) ) * u;
	return p + ( q - p ) * v;

}

const LEAN_GAIN = {
	palm: 1.22,
	treefern: 0.92,
	broadleaf: 0.96,
	mangrove: 0.72,
	cypress: 0.42,
	banana: 0.80,
	calamites: 0.75,
};
const LEAN_REACH = 19;

export function leanTree( world, kind, x, z, quat ) {

	const gain = LEAN_GAIN[ kind ];
	if ( ! gain || ! world || ! world.wet || ! world.inl ) return;
	const d = bankField( world );
	const here = sampleBankDist( world, d, x, z );
	if ( here > LEAN_REACH ) return;
	const e = world.cell * 0.6;
	let gx = sampleBankDist( world, d, x + e, z ) - sampleBankDist( world, d, x - e, z );
	let gz = sampleBankDist( world, d, x, z + e ) - sampleBankDist( world, d, x, z - e );
	const g = Math.hypot( gx, gz );
	if ( g < 1e-3 ) return;
	gx = - gx / g;
	gz = - gz / g;
	const s = Math.sin( x * 12.9898 + z * 78.233 ) * 43758.5453;
	const r = s - Math.floor( s );
	const near = 1 - Math.min( 1, Math.max( 0, ( here - 1.5 ) / ( LEAN_REACH - 1.5 ) ) );
	const angle = Math.min( 0.68, gain * near * near * ( 3 - 2 * near ) * ( 0.16 + 0.56 * r ) ) * ( r < 0.12 ? 0.15 : 1 );
	if ( angle < 0.02 ) return;
	const sn = Math.sin( angle / 2 );
	const x1 = gz * sn;
	const z1 = - gx * sn;
	const w1 = Math.cos( angle / 2 );
	const x2 = quat.x, y2 = quat.y, z2 = quat.z, w2 = quat.w;
	quat.set(
		w1 * x2 + x1 * w2 - z1 * y2,
		w1 * y2 - x1 * z2 + z1 * x2,
		w1 * z2 + x1 * y2 + z1 * w2,
		w1 * w2 - x1 * x2 - z1 * z2
	);

}
