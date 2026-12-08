		let zl = 0.52 - 0.74 * pow( au, 1.35 ) + 0.07 * exp( - pow( ( au - 0.13 ) / 0.05, 2 ) ) - 0.05 * exp( - pow( au / 0.05, 2 ) ) - 0.08 * pow( au, 5 );
		const zt = - 0.5 + 0.3 * pow( au, 0.8 ) + 0.02 - 0.08 * pow( au, 5 );
		if ( zl < zt + 0.004 ) zl = zt + 0.004;
		const th = 0.08 * pow( 1 - au, 1.15 ) + 0.004 + 0.12 * exp( - pow( u / 0.2, 2 ) ), ring = [];
		for ( let k = 0; k < M; k ++ ) {
			const a = k / M * TAU;
			ring.push( m.v( u, th * sin( a ) * ( 0.62 + 0.38 * cos( a ) ), mix( zt, zl, 0.5 + 0.5 * cos( a ) ), u ) );
		}
		rings.push( ring );
	}
	for ( let j = 0; j < NU; j ++ ) for ( let k = 0; k < M; k ++ ) {
		const k2 = ( k + 1 ) % M;
		m.quad( rings[ j ][ k ], rings[ j + 1 ][ k ], rings[ j + 1 ][ k2 ], rings[ j ][ k2 ] );
	}
	const tail = [];
	for ( let i = 0; i <= 5; i ++ ) tail.push( [ 0, 0, - 0.42 - i * 0.30 ] );
	const n0 = m.p.length / 3;
	m.tube( tail, ( k ) => 0.016 * ( 1 - k / 6 ), 4, true );
	for ( let k = n0; k < m.aux.length; k ++ ) m.aux[ k ] = 0;
	for ( const sx of [ - 1, 1 ] ) {
		const n1 = m.p.length / 3;
		m.tube( [ [ sx * 0.12, - 0.02, 0.48 ], [ sx * 0.135, - 0.05, 0.6 ], [ sx * 0.115, - 0.09, 0.69 ], [ sx * 0.085, - 0.125, 0.74 ] ], ( k ) => 0.045 * ( 1 - k / 4.4 ), 4, true );
		for ( let k = n1; k < m.aux.length; k ++ ) m.aux[ k ] = sx * 0.1;
	}
	return m;
}

export function meshFish() {
	const m = new SeakelpMesh();
	const X = [ 0.5, 0.3, 0.05, - 0.22, - 0.34 ], H = [ 0.01, 0.13, 0.17, 0.09, 0.035 ], Wd = [ 0.01, 0.05, 0.065, 0.03, 0.012 ], rings = [];
	for ( let i = 0; i < 5; i ++ ) {
		const r = [];
		for ( let k = 0; k < 4; k ++ ) {
			const a = k / 4 * TAU;
			r.push( m.v( X[ i ], sin( a ) * H[ i ], cos( a ) * Wd[ i ] ) );
		}
		rings.push( r );
	}
	for ( let i = 0; i < 4; i ++ ) for ( let k = 0; k < 4; k ++ ) {
		const k2 = ( k + 1 ) % 4;
		m.quad( rings[ i ][ k ], rings[ i + 1 ][ k ], rings[ i + 1 ][ k2 ], rings[ i ][ k2 ] );
	}
	const a = m.v( - 0.33, 0, 0 ), b = m.v( - 0.56, 0.2, 0 ), c = m.v( - 0.47, 0, 0 ), d = m.v( - 0.56, - 0.2, 0 );
	m.tri( a, b, c ); m.tri( a, c, d );
	return m;
}

// Explicit multi-band mesh library (35 meshes): near detail + lean mid/far silhouettes
export function buildAllSeakelpMeshes( LV = 0 ) {
	const spSeg = LV > 1 ? 9 : 12;
	const bSub = LV > 1 ? 1 : 2;
	const lgSub = LV > 1 ? 1 : 2;
	const lgFarSub = LV > 1 ? 0 : 1;
	const meshes = [
		// [0..3] boulders
		meshChunk( 1, bSub, LV <= 1, 0 ), meshChunk( 7, bSub, LV <= 1, 0 ), meshChunk( 13, bSub, LV <= 1, 0 ), meshChunk( 22, bSub, LV <= 1, 0 ),
		// [4..6] sponges (near)
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.38, 0, 0.65 ], [ 0.58, 0.3, 0.9 ], [ 0.58, 0.85, 1 ], [ 0.46, 1.08, 1 ], [ 0.34, 1.05, 0.5 ], [ 0.26, 0.55, 0.15 ], [ 0, 0.35, 0.05 ] ], spSeg, 0.3, 9 ),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.22, 0, 0.65 ], [ 0.32, 0.65, 0.9 ], [ 0.41, 1.32, 1 ], [ 0.34, 1.48, 0.9 ], [ 0.24, 1.32, 0.35 ], [ 0, 0.5, 0.05 ] ], spSeg, 0.35, 8 ),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.52, 0, 0.72 ], [ 0.74, 0.24, 1 ], [ 0.66, 0.48, 0.95 ], [ 0.46, 0.40, 0.4 ], [ 0, 0.14, 0.06 ] ], spSeg, 0.25, 10 ),
		// [7..9] coralBranch, coralFan, coralTubes (near)
		meshCoral( 0, LV > 1 ? 1 : 0 ), meshCoral( 1, LV > 1 ? 1 : 0 ), meshTubes( false, LV ),
	].map( ( m ) => m.build() );

	meshes.push(
		// [10..13] monuments & wildlife
		meshFluke( LV ),
		meshShip().build(),
		meshManta( LV ).build(),
		meshFish().build(),
		// [14..16] rockSm (near: 80 tris)
		meshChunk( 3, 1, false, 0 ).build(),
		meshChunk( 11, 1, false, 0 ).build(),
		meshChunk( 29, 1, false, 0 ).build(),
		// [17..19] rockLg (near)
		meshChunk( 5, lgSub, LV <= 1, 0 ).build(),
		meshChunk( 17, lgSub, LV <= 1, 0 ).build(),
		meshChunk( 41, lgSub, LV <= 1, 0 ).build(),
		// [20] pebble (20-tri perturbed icosahedron)
		meshChunk( 9, 0, false, 0 ).build(),
		// [21..22] coralBranch / coralFan (mid)
		meshCoral( 0, 1 ).build(),
		meshCoral( 1, 1 ).build(),
		// [23..25] rockLg (far)
		meshChunk( 5, lgFarSub, false, 0 ).build(),
		meshChunk( 17, lgFarSub, false, 0 ).build(),
		meshChunk( 41, lgFarSub, false, 0 ).build(),
		// [26..28] sponges (far: 6-seg low-ring lathe, ~48 tris)
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.54, 0.25, 0.85 ], [ 0.54, 0.98, 1 ], [ 0.34, 1.05, 0.5 ], [ 0, 0.4, 0.08 ] ], 6, 0.25, 6 ).build(),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.28, 0.45, 0.85 ], [ 0.40, 1.38, 1 ], [ 0.24, 1.36, 0.4 ], [ 0, 0.55, 0.08 ] ], 6, 0.3, 6 ).build(),
		meshLathe( [ [ 0, 0, 0.5 ], [ 0.72, 0.24, 1 ], [ 0.62, 0.48, 0.9 ], [ 0.38, 0.34, 0.3 ], [ 0, 0.14, 0.08 ] ], 6, 0.22, 6 ).build(),
		// [29..31] coralBranch / coralFan / coralTubes (far silhouettes: ~42-90 tris)
		meshCoral( 0, 2 ).build(),
		meshCoral( 1, 2 ).build(),
		meshTubes( true, LV ).build(),
		// [32..34] rockSm (far: 20 tris)
		meshChunk( 3, 0, false, 0 ).build(),
		meshChunk( 11, 0, false, 0 ).build(),
		meshChunk( 29, 0, false, 0 ).build(),
	);
	return meshes;
}
