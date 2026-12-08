			const y = surfaceYNear( x, T.wp[ k + 1 ], z, 0.85 );
			if ( y === null || y > seaLevel - 1.9 || Dw( x, y + 0.18, z ) > - 0.02 ) continue;
			const m = magAt( x, z, y ), zp = zoneP( x, z, y ), u = rnd();
			if ( m > 0.28 && u < m * 0.88 ) {
				for ( let j = 0; j < 4; j ++ ) leaf( small, x + rr( - 0.06, 0.06 ), y - 0.03, z + rr( - 0.06, 0.06 ), rr( 0.12, 0.34 ), rnd() * TAU, rr( 0.05, 0.75 ), rr( 0.04, 0.08 ), 0, 5, rnd(), rnd(), rr( 0.3, 0.7 ) );
				if ( rnd() < 0.05 ) glint( x, y + rr( 0.08, 0.22 ), z, 0, rnd(), 0.82 + rnd() * 0.18, rr( 0.015, 0.028 ), 0 );
			} else if ( u < m * 0.85 + 0.48 * max( zp, 0.45 ) * sstep( 0.40, 0.60, fbm( x * 0.09, 9, z * 0.09, 2 ) ) ) {
				for ( let j = 0; j < 3; j ++ ) leaf( small, x + rr( - 0.06, 0.06 ), y - 0.03, z + rr( - 0.06, 0.06 ), rr( 0.25, 0.7 ), rnd() * TAU, rr( 0.1, 0.8 ), rr( 0.05, 0.1 ), 0, 7, rnd(), rnd(), rr( 0.3, 0.8 ) );
			}
		}

		// --- Sponges and coral (clustered on solid rock across all depths, never floating off cliffs or buried)
		rseed( chunkSeed( cx, cz, 6 ) );
		const nCoralTrials = round( 660 * CORAL_DEN );
		for ( let i = 0; i < nCoralTrials; i ++ ) {
			const k = pickV(), x = T.wp[ k ], y = T.wp[ k + 1 ], z = T.wp[ k + 2 ];
			if ( ! inChunk( x, z ) || T.wn[ k + 1 ] < 0.10 || rnd() > 0.68 ) continue;
			const depth = seaLevel - y;
			if ( depth < 2.0 ) continue;
			const coralBias = depth < 30 ? 0.68 : depth > 100 ? 0.28 : 0.40;
			const n0 = [ T.wn[ k ], T.wn[ k + 1 ], T.wn[ k + 2 ] ], [ t1, t2 ] = tangent( n0 );
			const coral = T.wn[ k + 1 ] > 0.85 || rnd() < coralBias;
			const cnt = coral ? 2 + rnd() * 5 | 0 : 3 + rnd() * 8 | 0, sd = rnd();
			for ( let j = 0; j < cnt; j ++ ) {
				const a = rr( - 1, 1 ) * ( 0.45 + cnt * 0.11 ), b = rr( - 1, 1 ) * ( 0.45 + cnt * 0.11 );
				const s = snap( x + t1[ 0 ] * a + t2[ 0 ] * b, y + t1[ 1 ] * a + t2[ 1 ] * b, z + t1[ 2 ] * a + t2[ 2 ] * b, n0 );
				if ( ! s || ! inChunk( s[ 0 ], s[ 2 ] ) || seaAt( s[ 0 ], s[ 2 ] ) < 0.35 || s[ 1 ] > seaLevel - 1.9 ) continue;
				if ( s[ 4 ] < ( coral ? 0.15 : 0.28 ) ) continue;
				const maxSc = max( 0.25, ( ( seaLevel - s[ 1 ] ) - 0.8 ) * 0.6 );
				const sc = min( coral ? rr( 0.5, 1.4 ) : rr( 0.35, 0.95 ) * ( rnd() < 0.12 ? 1.5 : 1 ), maxSc );
				let ux = s[ 3 ], uy = s[ 4 ] + ( coral ? 0.52 : 0.72 ), uz = s[ 5 ];
				const l = hypot( ux, uy, uz ) || 1; ux /= l; uy /= l; uz /= l;
				// Verify solid rock behind base & clear water in front along growth direction
				if ( Dw( s[ 0 ] - s[ 3 ] * 0.24 * sc, s[ 1 ] - s[ 4 ] * 0.24 * sc, s[ 2 ] - s[ 5 ] * 0.24 * sc ) < 0.01 ) continue;
				if ( Dw( s[ 0 ] + ux * 0.48 * sc, s[ 1 ] + uy * 0.48 * sc, s[ 2 ] + uz * 0.48 * sc ) > - 0.04 ) continue;
				const [ st1, st2 ] = tangent( [ s[ 3 ], s[ 4 ], s[ 5 ] ] );
				const rFoot = 0.25 * sc;
				if ( Dw( s[ 0 ] + st1[ 0 ] * rFoot - s[ 3 ] * 0.25 * sc, s[ 1 ] + st1[ 1 ] * rFoot - s[ 4 ] * 0.25 * sc, s[ 2 ] + st1[ 2 ] * rFoot - s[ 5 ] * 0.25 * sc ) < - 0.25 ||
				     Dw( s[ 0 ] - st1[ 0 ] * rFoot - s[ 3 ] * 0.25 * sc, s[ 1 ] - st1[ 1 ] * rFoot - s[ 4 ] * 0.25 * sc, s[ 2 ] - st1[ 2 ] * rFoot - s[ 5 ] * 0.25 * sc ) < - 0.25 ||
				     Dw( s[ 0 ] + st2[ 0 ] * rFoot - s[ 3 ] * 0.25 * sc, s[ 1 ] + st2[ 1 ] * rFoot - s[ 4 ] * 0.25 * sc, s[ 2 ] + st2[ 2 ] * rFoot - s[ 5 ] * 0.25 * sc ) < - 0.25 ) continue;
				const q = qMul( qFromY( ux, uy, uz ), qAxis( 0, 1, 0, rnd() * TAU ) );
				solid( coral ? 7 + ( rnd() * 3 | 0 ) : 4 + ( rnd() * 3 | 0 ), s[ 0 ] - ux * 0.16 * sc, s[ 1 ] - uy * 0.16 * sc, s[ 2 ] - uz * 0.16 * sc, sc, q, coral ? 5 : 4, fract( sd + rr( - 0.03, 0.03 ) ), 1, 0 );
			}
		}

		// --- Scattered ground boulders, cliff rock chunks & pebbles across all depths
		rseed( chunkSeed( cx, cz, 9 ) );
		const nBould = round( 95 * DEN );
		for ( let i = 0; i < nBould; i ++ ) {
			const k = pickV();
			if ( T.wn[ k + 1 ] < 0.68 || ! inChunk( T.wp[ k ], T.wp[ k + 2 ] ) ) continue;
			const depth = seaLevel - T.wp[ k + 1 ];
			const sc = rr( 0.25, 1.3 ) * ( rnd() < 0.1 ? 2 : 1 );
			if ( depth < sc * 1.6 + 1.4 ) continue;
			const bx = T.wp[ k ], by = T.wp[ k + 1 ] - T.wn[ k + 1 ] * sc * 0.12, bz = T.wp[ k + 2 ];
			if ( Dw( bx, by - sc * 0.28, bz ) < - 0.05 || Dw( bx, by + sc * 0.65, bz ) > - 0.05 ) continue;
			solid( rnd() * 4 | 0, bx, by, bz, sc, qRand(), 1, rnd(), 1, 0 );
		}

		rseed( chunkSeed( cx, cz, 10 ) );
		const nRock = round( 2100 * DEN );
		for ( let i = 0; i < nRock; i ++ ) {
			const k = pickV(), x = T.wp[ k ], y = T.wp[ k + 1 ], z = T.wp[ k + 2 ], ny = T.wn[ k + 1 ];
			if ( ! inChunk( x, z ) || ( ny > 0.8 && rnd() < 0.6 ) ) continue;
			const sc = ( 0.35 + 2.1 * pow( rnd(), 2.6 ) ) * ( ny > 0.8 ? 0.5 : 1 ), q = qRand();
			if ( y + sc * 1.1 > seaLevel - 1.3 ) continue;
			if ( Dw( x + T.wn[ k ] * sc * 0.4, y + ny * sc * 0.4, z + T.wn[ k + 2 ] * sc * 0.4 ) > 0.1 ) continue;
			chunks[ ( sc > 1.15 ? 3 : 0 ) + ( rnd() * 3 | 0 ) ][ cellOf( x, z ) ].push( x - T.wn[ k ] * sc * 0.34 - x0, y - ny * sc * 0.34, z - T.wn[ k + 2 ] * sc * 0.34 - z0, sc, q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ], 1, rnd(), sc > 1.15 ? 0 : 64, 0 );
		}

		rseed( chunkSeed( cx, cz, 11 ) );
		const nPeb = round( 5800 * DEN );
		for ( let i = 0; i < nPeb; i ++ ) {
			const k = pickV(), x = T.wp[ k ] + rr( - 0.4, 0.4 ), z = T.wp[ k + 2 ] + rr( - 0.4, 0.4 );
			if ( T.wn[ k + 1 ] < 0.78 || ! inChunk( x, z ) ) continue;
			const y = surfaceYNear( x, T.wp[ k + 1 ], z, 0.7 );
			if ( y === null || y > seaLevel - 1.9 ) continue;
			const sc = 0.05 + 0.3 * pow( rnd(), 2 ), q = qRand();
			nth ++ % THIN || chunks[ 6 ][ cellOf( x, z ) ].push( x - x0, y - sc * 0.25, z - z0, sc, q[ 0 ], q[ 1 ], q[ 2 ], q[ 3 ], 1, rnd(), 24, 0 );
		}
	}

	// --- Floating boulder clusters suspended above deep seabeds (safely below sea surface)
	rseed( chunkSeed( cx, cz, 8 ) );
	const nBouldClusters = 1 + ( rnd() < 0.5 ? 1 : 0 );
	for ( let c = 0; c < nBouldClusters; c ++ ) {
		const bx = x0 + rr( 14, CHUNK_W - 14 ), bz = z0 + rr( 14, CHUNK_W - 14 );
		const bFloor = bYAt( bx, bz ), bDepth = seaLevel - bFloor;
		if ( bDepth < 34 || seaAt( bx, bz ) < 0.85 ) continue;
		const by = min( bFloor + rr( 18, 34 ), seaLevel - 9.0 ), bCount = 10 + ( rnd() * 10 | 0 ), bSpread = rr( 5, 8 );
		for ( let i = 0; i < bCount; i ++ ) {
			const sc = rnd() < 0.14 ? rr( 1.8, 3.1 ) : rr( 0.35, 1.45 );
			const x = bx + rr( - 1, 1 ) * bSpread, y = by + rr( - 1, 1 ) * bSpread * 0.6, z = bz + rr( - 1, 1 ) * bSpread;
			if ( ! inChunk( x, z ) || y + sc * 1.6 > seaLevel - 3.0 || Dw( x, y, z ) > - sc ) continue;
			const bob = rr( 0.12, 0.4 ), sd = rnd();
			solid( rnd() * 4 | 0, x, y, z, sc, qRand(), 1, sd, 1, bob );
			if ( sc > 1.1 ) {
				for ( let j = 0; j < 6; j ++ ) {
					const sy2 = y + rr( - 1.4, 1 ) * sc;
					if ( sy2 < seaLevel - 2.5 ) solid( rnd() * 4 | 0, x + rr( - 1.6, 1.6 ) * sc, sy2, z + rr( - 1.6, 1.6 ) * sc, rr( 0.1, 0.35 ), qRand(), 1, sd, 1, bob );
				}
			}
		}
	}

	// --- Procedural stone whale fluke monuments & sunken shipwrecks adapted to local depth everywhere
	const gy = ( x, z ) => { const f = floorsAt( x, z ); return f.length ? f[ f.length - 2 ] : bYAt( x, z ); };
	rseed( chunkSeed( cx, cz, 12 ) );
	if ( rnd() < 0.32 ) {
		const sx = x0 + rr( 20, CHUNK_W - 20 ), sz = z0 + rr( 20, CHUNK_W - 20 );
		if ( seaAt( sx, sz ) > 0.85 ) {
			const sy = gy( sx, sz ), floorDepth = seaLevel - sy;
			const yaw = rnd() * TAU;
			if ( grad( sx, sy, sz )[ 1 ] >= 0.72 ) {
				if ( rnd() < 0.60 && floorDepth >= 18.5 ) {
					const sc = min( rr( 0.85, 1.25 ), ( floorDepth - 2.4 ) / 17.2 );
					if ( Dw( sx, sy + 5 * sc, sz ) < - 0.5 ) {
						solid( 10, sx, sy - 0.6, sz, sc, qMul( qAxis( 0, 1, 0, yaw ), qMul( qAxis( 0, 0, 1, rr( - 0.18, 0.18 ) ), qAxis( 1, 0, 0, rr( - 0.3, 0.1 ) ) ) ), 2, rnd(), 1, 0 );
					}
				} else if ( floorDepth >= 25.5 ) {
					const sc = min( rr( 0.85, 1.15 ), ( floorDepth - 3.5 ) / 21.0 );
					if ( Dw( sx, sy + 6 * sc, sz ) < - 0.5 && Dw( sx + cos( yaw ) * 8 * sc, sy + 4 * sc, sz + sin( yaw ) * 8 * sc ) < - 0.3 && Dw( sx - cos( yaw ) * 8 * sc, sy + 4 * sc, sz - sin( yaw ) * 8 * sc ) < - 0.3 ) {
						solid( 11, sx, sy + 5.5 * sc, sz, sc, qMul( qAxis( 0, 1, 0, yaw ), qMul( qAxis( 0, 0, 1, rr( - 0.15, 0.15 ) ), qAxis( 1, 0, 0, rr( - 0.25, 0.32 ) ) ) ), 3, rnd(), 1, 0 );
					}
				}
			}
		}
	}

	// --- Fish schools & Manta rays: 3D terrain, boulder, monument & surface collision-free orbit solver
	const isWaterClear = ( px, py, pz, rH, rV, checkKelp ) => {
		if ( py + rV > seaLevel - 2.0 ) return false;
		if ( px - rH < ox + VS || px + rH > ox + ( NX_C - 2 ) * VS || pz - rH < oz + VS || pz + rH > oz + ( NZ_C - 2 ) * VS ) return false;
		if ( Dw( px, py, pz ) > - 0.35 ) return false;
		if ( Dw( px + rH, py, pz ) > - 0.30 || Dw( px - rH, py, pz ) > - 0.30 ) return false;
		if ( Dw( px, py, pz + rH ) > - 0.30 || Dw( px, py, pz - rH ) > - 0.30 ) return false;
		if ( Dw( px, py - rV, pz ) > - 0.30 || Dw( px, py + rV, pz ) > - 0.30 ) return false;
		if ( Dw( px + rH * 0.7, py - rV * 0.7, pz + rH * 0.7 ) > - 0.25 || Dw( px - rH * 0.7, py - rV * 0.7, pz - rH * 0.7 ) > - 0.25 ) return false;
		if ( Dw( px + rH * 0.7, py - rV * 0.7, pz - rH * 0.7 ) > - 0.25 || Dw( px - rH * 0.7, py - rV * 0.7, pz + rH * 0.7 ) > - 0.25 ) return false;
		for ( let i = 0; i < obstacles.length; i += 4 ) {
			const dx = px - obstacles[ i ], dy = py - obstacles[ i + 1 ], dz = pz - obstacles[ i + 2 ], rr0 = obstacles[ i + 3 ];
			if ( dx * dx + dz * dz < ( rr0 + rH ) * ( rr0 + rH ) && abs( dy ) < rr0 + rV ) return false;
		}
		if ( checkKelp ) {
			for ( let i = 0; i < kelpCols.length; i += 4 ) {
				const dx = px - kelpCols[ i ], dz = pz - kelpCols[ i + 2 ], ky0 = kelpCols[ i + 1 ], kh = kelpCols[ i + 3 ];
				if ( dx * dx + dz * dz < ( rH + 1.0 ) * ( rH + 1.0 ) && py + rV > ky0 && py - rV < ky0 + kh + 0.5 ) return false;
			}
		}
		return true;
	};
	const fish = [], mantas = [];
	rseed( chunkSeed( cx, cz, 14 ) );
	const nSchools = 1 + ( rnd() < 0.65 ? 1 : 0 );
	for ( let s = 0; s < nSchools; s ++ ) {
		const count = round( ( 180 + ( rnd() * 140 | 0 ) ) * ( LV > 1 ? 0.45 : LV === 1 ? 0.72 : 1.0 ) ), sz = rr( 0.28, 0.34 ), dir = rnd() < 0.5 ? 1 : - 1, seed = rnd();
		let placed = false;
		for ( let attempt = 0; attempt < 24 && ! placed; attempt ++ ) {
			const rad = min( rr( 9, 20 ), attempt > 12 ? 12 : 20 );
			const margin = rad + 4.0;
			if ( margin * 2 >= CHUNK_W ) continue;
			const fx = x0 + rr( margin, CHUNK_W - margin ), fz = z0 + rr( margin * 0.7, CHUNK_W - margin * 0.7 );
			const bY = bYAt( fx, fz ), depth = seaLevel - bY;
			if ( depth < 6.0 || seaAt( fx, fz ) < 0.75 ) continue;
			if ( seaAt( fx + rad, fz ) < 0.45 || seaAt( fx - rad, fz ) < 0.45 || seaAt( fx, fz + rad * 0.6 ) < 0.45 || seaAt( fx, fz - rad * 0.6 ) < 0.45 ) continue;
			const vScale = min( 1, rad / 14 ), sScale = min( 1, rad / 12 );
			const ampY = 2.2 * vScale, rH = 2.8 * sScale + 0.6, rV = 1.8 * sScale + 0.5;
			const yLo = bY + ampY + rV + 0.8, yHi = seaLevel - 2.3 - ampY - rV;
			if ( yLo >= yHi ) continue;
			const fyPref = clamp( bY + depth * rr( 0.38, 0.70 ), yLo, yHi );
			const candYs = [ fyPref, mix( fyPref, yHi, 0.45 ), yHi - 0.5, mix( yLo, yHi, 0.5 ) ];
			for ( const fy of candYs ) {
				if ( fy < yLo || fy > yHi ) continue;
				let ok = true;
				for ( let k = 0; k < 32; k ++ ) {
					const ta = ( k / 32 ) * TAU;
					const px = fx + rad * cos( ta ), pz = fz + rad * 0.6 * sin( ta );
					const py = fy + ampY * sin( 3 * ta + seed * 17 );
					if ( ! isWaterClear( px, py, pz, rH, rV, false ) ) { ok = false; break; }
				}
				if ( ok ) {
					for ( let i = 0; i < count; i ++ ) fish.push( fx - x0, fy, fz - z0, rad, rnd(), dir * 1.9 / rad, sz, seed );
					placed = true;
					break;
				}
			}
		}
	}
	const nMantas = 1 + ( rnd() < 0.45 ? 1 : 0 );
	for ( let m = 0; m < nMantas; m ++ ) {
		const phase0 = rnd() * TAU, mSpeed = ( rnd() < 0.5 ? 1 : - 1 ) * rr( 0.05, 0.085 ), sz = rr( 3.4, 5.0 ), mSeed = rnd();
		let placed = false;
		for ( let pass = 0; pass < 2 && ! placed; pass ++ ) {
			const checkKelp = pass === 0;
			for ( let attempt = 0; attempt < 20 && ! placed; attempt ++ ) {
				const rad = min( rr( 11, 22 ), attempt > 10 ? 15 : 22 );
				const wingPad = sz * 0.95 + 1.4;
				const marginX = rad + wingPad + 1.0, marginZ = rad * 0.75 + wingPad + 1.0;
				if ( marginX * 2 >= CHUNK_W || marginZ * 2 >= CHUNK_W ) continue;
				const mx = x0 + rr( marginX, CHUNK_W - marginX ), mz = z0 + rr( marginZ, CHUNK_W - marginZ );
				const bY = bYAt( mx, mz ), depth = seaLevel - bY;
				if ( depth < 10.0 || seaAt( mx, mz ) < 0.8 ) continue;
				if ( seaAt( mx + rad, mz ) < 0.5 || seaAt( mx - rad, mz ) < 0.5 || seaAt( mx, mz + rad * 0.75 ) < 0.5 || seaAt( mx, mz - rad * 0.75 ) < 0.5 ) continue;
				const vScale = min( 1, rad / 16 );
				const ampY = 2.5 * vScale, rV = 1.25;
				const yLo = bY + ampY + rV + 1.2, yHi = seaLevel - 2.5 - ampY - rV;
				if ( yLo >= yHi ) continue;
				const myPref = clamp( bY + depth * rr( 0.48, 0.76 ), yLo, yHi );
				const candYs = [ myPref, mix( myPref, yHi, 0.5 ), yHi - 0.4, mix( yLo, yHi, 0.6 ) ];
				for ( const my of candYs ) {
					if ( my < yLo || my > yHi ) continue;
					let ok = true;
					for ( let k = 0; k < 40; k ++ ) {
						const ta = ( k / 40 ) * TAU;
						const px = mx + rad * cos( ta ), pz = mz + rad * 0.75 * sin( ta );
						const py = my + ampY * sin( 2 * ta + mSeed );
						if ( ! isWaterClear( px, py, pz, wingPad, rV, checkKelp ) ) { ok = false; break; }
					}
					if ( ok ) {
						mantas.push( mx - x0, my, mz - z0, rad, phase0, mSpeed, sz, mSeed );
						placed = true;
						break;
					}
				}
			}
		}
	}

	// --- Pack leaves & instances per subcell
	const pack = ( L, step = 1, wm = 1 ) => {
		let n = 0; const start = new Uint32Array( nCells + 1 );
		for ( let c = 0; c < nCells; c ++ ) { start[ c ] = n; n += Math.ceil( L[ c ].length / 12 / step ); }
		start[ nCells ] = n;
		const buf = new ArrayBuffer( max( n, 1 ) * 36 ), f = new Float32Array( buf ), u8 = new Uint8Array( buf ), lo = new Float32Array( nCells ).fill( 1e9 ), hi = new Float32Array( nCells ).fill( - 1e9 );
		let k = 0;
		for ( let c = 0; c < nCells; c ++ ) {
			const a = L[ c ];
			for ( let i = 0; i < a.length; i += 12 * step, k ++ ) {
				for ( let j = 0; j < 8; j ++ ) f[ k * 9 + j ] = a[ i + j ];
				f[ k * 9 + 6 ] *= wm;
				u8[ k * 36 + 32 ] = a[ i + 8 ];
				u8[ k * 36 + 33 ] = a[ i + 9 ] * 255;
				u8[ k * 36 + 34 ] = a[ i + 10 ] * 255;
				u8[ k * 36 + 35 ] = a[ i + 11 ] * 255;
				const y = a[ i + 1 ], l = a[ i + 3 ];
				if ( y - l < lo[ c ] ) lo[ c ] = y - l;
				if ( y + l > hi[ c ] ) hi[ c ] = y + l;
			}
		}
		return { buf, n, start, lo, hi };
	};

	const sol = { data: [], ranges: [] }; let si = 0;
	for ( let m = 0; m < 12; m ++ ) {
		const a = solids[ m ] || [];
		sol.ranges.push( [ si, a.length / 12 ] );
		si += a.length / 12;
		for ( let i = 0; i < a.length; i ++ ) sol.data.push( a[ i ] );
	}
	const packC = ( L ) => {
		let n = 0; const start = new Uint32Array( nCells + 1 );
		for ( let c = 0; c < nCells; c ++ ) { start[ c ] = n; n += L[ c ].length / 12; }
		start[ nCells ] = n;
		const data = new Float32Array( max( n, 1 ) * 12 ), lo = new Float32Array( nCells ).fill( 1e9 ), hi = new Float32Array( nCells ).fill( - 1e9 );
		let k = 0;
		for ( let c = 0; c < nCells; c ++ ) {
			const a = L[ c ];
			for ( let i = 0; i < a.length; i += 12 ) {
				for ( let j = 0; j < 12; j ++ ) data[ k ++ ] = a[ i + j ];
				lo[ c ] = min( lo[ c ], a[ i + 1 ] - 3 );
				hi[ c ] = max( hi[ c ], a[ i + 1 ] + 3 );
			}
		}
		return { data, n, start, lo, hi };
	};

	// Subcell-bucketed glints (8 floats per glint) so glints frustum-cull and distance-cull cleanly
	const packGlints = ( L ) => {
		let n = 0; const start = new Uint32Array( nCells + 1 );
		for ( let c = 0; c < nCells; c ++ ) { start[ c ] = n; n += L[ c ].length / 8; }
		start[ nCells ] = n;
		const data = new Float32Array( max( n, 1 ) * 8 ), lo = new Float32Array( nCells ).fill( 1e9 ), hi = new Float32Array( nCells ).fill( - 1e9 );
		if ( ! n ) data[ 1 ] = - 1000;
		let k = 0;
		for ( let c = 0; c < nCells; c ++ ) {
			const a = L[ c ];
			for ( let i = 0; i < a.length; i += 8 ) {
				for ( let j = 0; j < 8; j ++ ) data[ k ++ ] = a[ i + j ];
				const y = a[ i + 1 ];
				if ( y - 1 < lo[ c ] ) lo[ c ] = y - 1;
				if ( y + 1 > hi[ c ] ) hi[ c ] = y + 1;
			}
		}
		return { data, n, start, lo, hi };
	};

	// Far leaves: only non-column ribbons (type < 16); kelp columns switch to 8-tri cross-plane imposters
	const ribbons = big.map( ( a ) => {
		const o = [];
		for ( let i = 0; i < a.length; i += 12 ) if ( a[ i + 8 ] < 16 ) for ( let j = 0; j < 12; j ++ ) o.push( a[ i + j ] );
		return o;
	} );

	return {
		glints: packGlints( glints ),
		chunks: chunks.map( packC ),
		props: props.map( packC ),
		big: pack( big ),
		bigF: pack( ribbons, 2, 1.5 ),
		cols: pack( cols ),
		small: pack( small ),
		solids: { data: new Float32Array( sol.data ), ranges: sol.ranges, nSolid: si },
		fish: new Float32Array( fish.length ? fish : [ 0, - 1000, 0, 1, 0, 0, 0, 0 ] ),
		nFish: fish.length / 8,
		mantas: new Float32Array( mantas.length ? mantas : [ 0, - 1000, 0, 1, 0, 0, 0, 0 ] ),
		nManta: mantas.length / 8,
	};
}

// ---------------------------------------------------------------- exact seakelp2 procedural shared static meshes
export function meshChunk( sd, sub = 2, det = sub > 2, LV = 0 ) {
	if ( LV > 1 && sub > 1 ) sub --;
	rseed( 100 + sd );
	const pl = [];
	for ( let i = 0; i < 4; i ++ ) {
		const q = qRand();
		pl.push( [ q[ 0 ], q[ 1 ], q[ 2 ], rr( 0.8, 0.98 ) ] );
		const l = hypot( q[ 0 ], q[ 1 ], q[ 2 ] ) || 1;
		pl[ i ][ 0 ] /= l; pl[ i ][ 1 ] /= l; pl[ i ][ 2 ] /= l;
	}
	return icosphere( sub, ( x, y, z ) => {
		const r = 1 + ( fbm( x * 1.6 + sd, y * 1.6, z * 1.6, 2 ) - 0.5 ) * 0.9 + ( det ? ( fbm( x * 4 + sd, y * 4, z * 4, 2 ) - 0.5 ) * 0.25 : 0 );
		let px = x * r, py = y * r * 0.8, pz = z * r;
		for ( const p of pl ) {
			const d = px * p[ 0 ] + py * p[ 1 ] + pz * p[ 2 ] - p[ 3 ];
			if ( d > 0 ) { px -= p[ 0 ] * d; py -= p[ 1 ] * d; pz -= p[ 2 ] * d; }
		}
		return [ px, py, pz ];
	} );
}

export function meshLathe( prof, seg, lump, ribs = 0 ) {
	const m = new SeakelpMesh(), rings = [];
	for ( const [ r, h, ao ] of prof ) {
		const ring = [];
		for ( let s = 0; s < seg; s ++ ) {
			const a = s / seg * TAU;
			const rl = r * ( 1 + lump * ( fbm( cos( a ) * 1.5 + h * 2, h * 3, sin( a ) * 1.5, 2 ) - 0.5 ) + 0.07 * cos( ribs * a + h * 1.5 ) );
			ring.push( m.v( cos( a ) * rl, h, sin( a ) * rl, ao ) );
		}
		rings.push( ring );
	}
	for ( let k = 0; k < rings.length - 1; k ++ ) for ( let s = 0; s < seg; s ++ ) {
		const s2 = ( s + 1 ) % seg;
		m.quad( rings[ k ][ s ], rings[ k + 1 ][ s ], rings[ k + 1 ][ s2 ], rings[ k ][ s2 ] );
	}
	return m;
}

// lod: 0 = full close-up, 1 = mid (depth 2, fuller radius), 2 = far reef silhouette (depth 1, ~45-55 tris)
export function meshCoral( fan, lod = 0 ) {
	const lv = typeof lod === 'boolean' ? ( lod ? 1 : 0 ) : lod;
	rseed( 200 + fan );
	const m = new SeakelpMesh();
	const nrm = ( v ) => { const l = hypot( ...v ) || 1; return v.map( ( c ) => c / l ); };
	const maxDepth = lv === 2 ? 1 : lv === 1 ? 2 : 3;
	const rScale = lv === 2 ? 1.45 : lv === 1 ? 1.25 : 1.0;
	const lScale = lv === 2 ? 1.16 : lv === 1 ? 1.08 : 1.0;
	const br = ( p, d, r, len, depth ) => {
		const pts = [ p ]; let q = p;
		for ( let i = 0; i < 3; i ++ ) {
			d = nrm( [ d[ 0 ] + rr( - 0.3, 0.3 ), d[ 1 ] + rr( - 0.1, 0.3 ), d[ 2 ] + ( fan ? rr( - 0.05, 0.05 ) : rr( - 0.3, 0.3 ) ) ] );
			q = [ q[ 0 ] + d[ 0 ] * len / 3, q[ 1 ] + d[ 1 ] * len / 3, q[ 2 ] + d[ 2 ] * len / 3 ];
			pts.push( q );
		}
		if ( ! depth ) pts.push( [ q[ 0 ] + d[ 0 ] * r * 1.6, q[ 1 ] + d[ 1 ] * r * 1.6, q[ 2 ] + d[ 2 ] * r * 1.6 ] );
		if ( lv > 0 ) m.tube( depth ? [ pts[ 0 ], pts[ 3 ] ] : [ pts[ 0 ], pts[ 3 ], pts[ 4 ] ], ( k ) => ( k > 1 ? r * 0.42 : r * ( 1 - 0.22 * k ) ) * rScale, 3, true, ( k ) => clamp( 1 - ( depth + 1 - k ) / ( maxDepth + 2 ), 0, 1 ) );
		else m.tube( pts, ( k ) => k > 3 ? r * 0.36 : r * ( 1 - 0.22 * k / 3 ), 4, true, ( k ) => clamp( 1 - ( depth + 1 - k / 3 ) / 5, 0, 1 ) );
		if ( depth > 0 ) {
			const n = 2 + ( rnd() < 0.5 ? 1 : 0 );
			for ( let i = 0; i < n; i ++ ) br( q, nrm( [ d[ 0 ] + rr( - 0.8, 0.8 ), d[ 1 ] + rr( - 0.1, 0.5 ), d[ 2 ] + ( fan ? rr( - 0.08, 0.08 ) : rr( - 0.8, 0.8 ) ) ] ), r * 0.78, len * 0.8, depth - 1 );
		}
	};
	const n0 = fan ? 1 : 2 + ( rnd() * 2 | 0 );
	for ( let i = 0; i < n0; i ++ ) br( [ rr( - 0.06, 0.06 ), - 0.05, rr( - 0.06, 0.06 ) ], nrm( [ rr( - 0.5, 0.5 ), 1, fan ? 0 : rr( - 0.5, 0.5 ) ] ), fan ? 0.06 : 0.08, ( fan ? 0.5 : 0.45 ) * lScale, maxDepth );
	return m;
}

export function meshTubes( far = false, LV = 0 ) {
	rseed( 210 );
	const m = new SeakelpMesh();
	const count = far ? 5 : LV > 1 ? 6 : 7;
	const sides = far ? 4 : LV > 1 ? 6 : 7;
	const segs = far ? 2 : 3;
	for ( let i = 0; i < count; i ++ ) {
		const a = rnd() * TAU, r0 = rr( 0, 0.28 ), h = rr( 0.45, 1.1 ), rad = rr( 0.075, 0.125 ) * ( far ? 1.18 : 1 ), lean = rr( 0.05, 0.3 ), pts = [];
		for ( let k = 0; k <= segs; k ++ ) pts.push( [ cos( a ) * ( r0 + lean * k / segs * h ), h * k / segs, sin( a ) * ( r0 + lean * k / segs * h ) ] );
		m.tube( pts, ( k ) => rad * ( 0.8 + 0.25 * k / segs ), sides, false, ( k ) => 0.35 + 0.65 * k / segs );
		const e = pts[ segs ], n = m.p.length / 3, c = m.v( e[ 0 ], e[ 1 ] - rad * 1.2, e[ 2 ], 0.05 );
		for ( let s2 = 0; s2 < sides; s2 ++ ) m.tri( n - sides + s2, n - sides + ( s2 + 1 ) % sides, c );
	}
	return m;
}

export function meshFluke( LV = 0 ) {
	const C = [];
	const chain = ( pts, zs ) => { for ( let i = 0; i < pts.length - 1; i ++ ) C.push( [ ...pts[ i ], ...pts[ i + 1 ], zs ] ); };
	chain( [ [ 0, - 1.6, 3.7, 1.2 ], [ 0, 1.8, 2.35, 0.98 ], [ 0, 4.6, 1.0, 0.76 ], [ 0, 6.9, 0.1, 0.6 ] ], 0.8 );
	chain( [ [ 0, 6.6, 0.1, 0.72 ], [ 1.9, 7.9, 0, 0.98 ], [ 3.9, 8.8, - 0.1, 0.9 ], [ 5.7, 9.8, - 0.25, 0.64 ], [ 7.0, 11.2, - 0.4, 0.38 ], [ 7.7, 12.8, - 0.55, 0.2 ], [ 7.9, 14.1, - 0.65, 0.1 ] ], 0.18 );
	chain( [ [ 0, 6.6, 0.1, 0.72 ], [ - 1.7, 8.3, 0.05, 0.96 ], [ - 3.3, 9.7, - 0.05, 0.88 ], [ - 4.7, 11.2, - 0.2, 0.64 ], [ - 5.6, 12.9, - 0.4, 0.38 ], [ - 6.0, 14.6, - 0.5, 0.2 ], [ - 5.9, 15.9, - 0.6, 0.1 ] ], 0.18 );
	const sdf = ( x, y, z ) => {
		let d = 1e9;
		for ( const c of C ) {
			const zs = c[ 8 ], pz = z / zs, az = c[ 2 ] / zs, bz = c[ 6 ] / zs;
			const bax = c[ 4 ] - c[ 0 ], bay = c[ 5 ] - c[ 1 ], baz = bz - az, pax = x - c[ 0 ], pay = y - c[ 1 ], paz = pz - az;
			const h = clamp( ( pax * bax + pay * bay + paz * baz ) / ( bax * bax + bay * bay + baz * baz ), 0, 1 );
			const e = ( hypot( pax - bax * h, pay - bay * h, paz - baz * h ) - mix( c[ 3 ], c[ 7 ], h ) ) * zs;
			const k = 0.45, hh = max( k - abs( d - e ), 0 ) / k;
			d = min( d, e ) - hh * hh * k * 0.25;
		}
		return d;
	};
	const vs = LV > 1 ? 0.22 : 0.15, ox = - 7.6, oy = - 2.6, oz = - 2.2;
	const nx = Math.ceil( 16.7 / vs ), ny = Math.ceil( 19.4 / vs ), nz = Math.ceil( 6.8 / vs );
	const D = new Float32Array( nx * ny * nz );
	for ( let z = 0; z < nz; z ++ ) for ( let y = 0; y < ny; y ++ ) for ( let x = 0; x < nx; x ++ ) D[ x + nx * ( y + ny * z ) ] = - sdf( ox + x * vs, oy + y * vs, oz + z * vs );
	const sn = surfaceNets( D, nx, ny, nz ), smp = sampler3( D, nx, ny, nz );
	const vb = new ArrayBuffer( sn.nv * 16 ), f = new Float32Array( vb ), s = new Int8Array( vb );
	for ( let k = 0; k < sn.nv; k ++ ) {
		const x = sn.pos[ k * 3 ], y = sn.pos[ k * 3 + 1 ], z = sn.pos[ k * 3 + 2 ], e = 0.7;
		const ax = smp( x - e, y, z ) - smp( x + e, y, z );
		const ay = smp( x, y - e, z ) - smp( x, y + e, z );
		const az = smp( x, y, z - e ) - smp( x, y, z + e );
		const l = hypot( ax, ay, az ) || 1;
		f[ k * 4 ] = ox + x * vs; f[ k * 4 + 1 ] = oy + y * vs; f[ k * 4 + 2 ] = oz + z * vs;
		s[ k * 16 + 12 ] = round( ax / l * 127 );
		s[ k * 16 + 13 ] = round( ay / l * 127 );
		s[ k * 16 + 14 ] = round( az / l * 127 );
		s[ k * 16 + 15 ] = 127;
	}
	return { vb, ib: new Uint32Array( sn.idx ), nv: sn.nv };
}

export function meshShip() {
	rseed( 220 );
	const m = new SeakelpMesh(), Lh = 17, B = 5.6, Dp = 7.6;
	const hb = ( x ) => B * pow( max( 1 - pow( abs( x / Lh ), x < 0 ? 3.6 : 2.6 ), 0 ), 0.5 );
	const dp = ( x ) => Dp * ( 1 - 0.36 * pow( abs( x / Lh ), 2.5 ) );
	const sheer = ( x ) => 0.5 + ( x > 0 ? 3.0 : 3.8 ) * pow( abs( x / Lh ), 2.2 );
	const pt = ( x, ph, off = 0 ) => {
		const b = hb( x ) + off, d = dp( x ) + off, s = sheer( x );
		return [ x, s - ( d + s ) * pow( max( cos( ph ), 0 ), 0.66 ), b * Math.sign( ph ) * pow( abs( sin( ph ) ), 0.8 ) ];
	};
	const out = ( p ) => { const l = hypot( p[ 1 ] + 0.5, p[ 2 ] * 1.3 ) || 1; return [ 0, ( p[ 1 ] + 0.5 ) / l, p[ 2 ] * 1.3 / l ]; };
	const up = () => [ 0, 1, 0 ];
	const keel = [];
	for ( let i = 0; i <= 44; i ++ ) {
		const x = mix( - Lh - 1.0, Lh + 2.4, i / 44 ), e = max( abs( x ) / Lh - 0.78, 0 ) * 4.2;
		keel.push( [ x, - dp( clamp( x, - Lh, Lh ) ) - 0.3 + e * e * e * 4.2, 0 ] );
	}
	m.sweep( keel, 0.55, 0.95, up );
	for ( let x = - Lh + 0.7; x < Lh - 0.3; x += 0.8 ) {
		const a0 = rnd() < 0.1 ? rr( - 0.9, - 0.2 ) : - PI / 2, a1 = rnd() < 0.1 ? rr( 0.2, 0.9 ) : PI / 2, pts = [];
		for ( let i = 0; i <= 16; i ++ ) pts.push( pt( x, mix( a0, a1, i / 16 ) ) );
		m.sweep( pts, 0.24, 0.3, out );
	}
	const holeX = rr( - 6, 2 ), holeS = rnd() < 0.5 ? 1 : - 1;
	const BR = [ [ holeX, holeS * 0.8, 3.2, 0.42 ], [ 7, - holeS * 0.95, 2.4, 0.34 ], [ 12, holeS * 0.5, 1.7, 0.28 ], [ - 11, - holeS * 0.55, 2.1, 0.3 ] ];
	const holed = ( x, ph ) => {
		for ( const h of BR ) {
			const a = ( x - h[ 0 ] ) / h[ 2 ], b = ( ph - h[ 1 ] ) / h[ 3 ];
			if ( a * a + b * b < 1 + 0.45 * sin( x * 3.1 + ph * 9 ) ) return true;
		}
		return false;
	};
	const NS = 14, xs = [];
	for ( let x = - Lh + 0.35; x <= Lh - 0.3; x += 0.85 ) xs.push( x );
	for ( let j = 0; j < NS; j ++ ) {
		const p0 = mix( - 1.5, 1.5, j / NS ), p1 = mix( - 1.5, 1.5, ( j + 1 ) / NS ), sg = p0 + p1 < 0 ? - 1 : 1, lo = sg < 0 ? p1 : p0, hi = sg < 0 ? p0 : p1;
		let pv = null;
		for ( const x of xs ) {
			const cu = [ m.v( ...pt( x, lo, 0.27 ) ), m.v( ...pt( x, hi, 0.14 ) ), m.v( ...pt( x, lo, 0.1 ) ), m.v( ...pt( x, hi, 0.1 ) ) ];
			if ( pv && ! holed( x - 0.42, ( p0 + p1 ) / 2 ) ) {
				if ( sg > 0 ) { m.quad( pv[ 0 ], pv[ 1 ], cu[ 1 ], cu[ 0 ] ); m.quad( pv[ 2 ], cu[ 2 ], cu[ 3 ], pv[ 3 ] ); }
				else { m.quad( pv[ 0 ], cu[ 0 ], cu[ 1 ], pv[ 1 ] ); m.quad( pv[ 2 ], pv[ 3 ], cu[ 3 ], cu[ 2 ] ); }
			}
			pv = cu;
		}
	}
	for ( const sgn of [ - 1, 1 ] ) {
		let pts = [];
		for ( let x = - Lh + 0.6; x <= Lh - 0.6; x += 1 ) pts.push( pt( x, sgn * PI / 2, 0.2 ) );
		m.sweep( pts, 0.3, 0.28, up );
		for ( let j = 0; j < 3; j ++ ) {
			pts = [];
			for ( let x = - Lh + 0.4; x <= - Lh + 8.5 - j; x += 0.9 ) pts.push( [ x, sheer( x ) + 0.55 + j * 0.86, sgn * ( max( hb( x ), 2.6 ) + 0.15 ) ] );
			m.sweep( pts, 0.82, 0.09, () => [ 0, 0, sgn ] );
		}
	}
	for ( let y = - 3; y < sheer( - Lh ) + 3; y += 0.86 ) {
		const w = max( 1.2, 2.9 * sstep( - 4.5, 1.5, y ) );
		if ( rnd() < 0.9 ) m.sweep( [ [ - Lh + 0.35, y, - w ], [ - Lh + 0.35, y, w ] ], 0.82, 0.1, () => [ 1, 0, 0 ] );
	}
	for ( let x = - Lh + 2; x < Lh - 2; x += rr( 1.8, 3.2 ) ) m.sweep( [ [ x, sheer( x ) - 0.25, - hb( x ) ], [ x, sheer( x ) - 0.2, 0 ], [ x, sheer( x ) - 0.25, hb( x ) ] ], 0.26, 0.26, up );
	for ( let z = - 3.9; z <= 3.9; z += 0.62 ) {
		let x = - Lh + rr( 1, 5 );
		while ( x < Lh - 4 ) {
			const x1 = min( x + rr( 3, 9 ), Lh - 3.5 );
			if ( rnd() < 0.6 ) {
				const pts = [];
				for ( let xx = x; xx <= x1; xx += 1 ) if ( hb( xx ) > abs( z ) + 0.3 ) pts.push( [ xx, sheer( xx ) - 0.05, z ] );
				if ( pts.length > 1 ) m.sweep( pts, 0.56, 0.07, up );
			}
			x = x1 + rr( 0.5, 3 );
		}
	}
	m.sweep( [ [ 7, - Dp + 0.6, 0 ], [ 7.1, 1, 0 ], [ 7.4, 8, 0.3 ], [ 7.8, 15, 0.8 ] ], ( k ) => 0.62 - k * 0.1, ( k ) => 0.62 - k * 0.1, () => [ 1, 0, 0 ] );
	m.sweep( [ [ 7.5, 9.5, - 5.2 ], [ 7.5, 9.6, 0.3 ], [ 7.5, 9.2, 5.6 ] ], 0.26, 0.26, up );
	m.sweep( [ [ 7.7, 13.2, - 3.2 ], [ 7.7, 13.3, 3.6 ] ], 0.2, 0.2, up );
	m.sweep( [ [ - 3, - Dp + 0.6, 0 ], [ - 3.2, 1, 0.2 ], [ - 3.9, 6, 1.0 ], [ - 5.2, 9.5, 2.6 ] ], ( k ) => 0.74 - k * 0.1, ( k ) => 0.74 - k * 0.1, () => [ 1, 0, 0 ] );
	m.sweep( [ [ Lh + 1.4, 2.6, 0 ], [ Lh + 8, 5.2, 0.2 ] ], 0.34, 0.34, up );
	return m;
}

export function meshManta( LV = 0 ) {
	const m = new SeakelpMesh(), NU = LV > 1 ? 22 : 32, M = LV > 1 ? 10 : 12, rings = [];
	for ( let j = 0; j <= NU; j ++ ) {
		const u = j / NU * 2 - 1, au = abs( u );
