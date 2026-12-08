						const tc = this._tint( 0.24, 0.14, 0.90 );
						this._pushRec( out[ 'calamites' + v ], rx, s.h - 0.04, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;
						continue;

					}

					// 5) Half-submerged mossy swamp logs & river boulders
					if ( s.h > - 0.50 && roll < 0.06 * qDensity ) {

						if ( s.swamp > 0.25 ) {

							const v = rand() < 0.5 ? 0 : 1;
							const sc = 0.75 + rand() * 0.55;
							this._euler.set( ( rand() - 0.5 ) * 0.12, rand() * TAU, ( rand() - 0.5 ) * 0.12 );
							this._quat.setFromEuler( this._euler );
							const tc = this._tint( 0.14, 0.08, 0.88 + rand() * 0.16 );
							this._pushRec( out[ 'log' + v ], rx, s.h + 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
							any = true;

						} else if ( s.fresh > 0.25 ) {

							// Smooth mossy river rocks sticking out of woodland streams (Image 6!)
							const v = ( rand() * 3 ) | 0;
							const sc = 0.45 + rand() * 0.72;
							this._euler.set( ( rand() - 0.5 ) * 0.15, rand() * TAU, ( rand() - 0.5 ) * 0.15 );
							this._quat.setFromEuler( this._euler );
							const tc = this._tint( 0.31, 0.32, 0.78 + rand() * 0.16 ); // mossy river stone
							this._pushRec( out[ 'boulder' + v ], rx, s.h + 0.08, rz, sc * 0.72, sc, this._quat, tc.r, tc.g, tc.b );
							any = true;

						}

					}
					continue;

				}

				// ================================================================
				// B. DRY LAND, SWAMP HUMMOCKS, BEACHES & ROCKY HEADLANDS
				// ================================================================
				const isCoastalBeach = s.seaDist < 52 && s.fresh < 0.15 && s.swamp < 0.15;

				// Sculpted coastal boulders along rocky headlands & coves (Images 3/4/5) + driftwood on upper swash
				if ( isCoastalBeach && s.h < 1.35 ) {

					if ( s.h > - 0.3 && ( s.slope > 0.12 || micro > 0.86 ) && micro > 0.56 && rand() < ( 0.12 + 0.12 * sstep( 0.12, 0.4, s.slope ) ) * qDensity ) {

						const v = ( rand() * 3 ) | 0;
						const sc = 0.65 + rand() * 1.35;
						this._euler.set( ( rand() - 0.5 ) * 0.22, rand() * TAU, ( rand() - 0.5 ) * 0.22 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.11, 0.06, 0.92 + rand() * 0.16 );
						this._pushRec( out[ 'boulder' + v ], rx, s.h - 0.14, rz, sc * 0.85, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;

					} else if ( s.h > 0.72 && s.slope < 0.18 && patch > 0.68 && rand() < 0.018 * qDensity ) {

						const v = rand() < 0.5 ? 0 : 1;
						const sc = 0.68 + rand() * 0.52;
						this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
						this._quat.setFromEuler( this._euler );
						const tc = this._tint( 0.10, 0.06, 1.05 + rand() * 0.15 ); // sun-bleached beach driftwood
						this._pushRec( out[ 'log' + v ], rx, s.h - 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
						any = true;

					}
					continue;

				}

				const inBeachJungle = s.seaDist < 120 && s.h >= 1.35 && s.h < 22 && s.swamp < 0.18;
				const inSwampBank = s.swamp > 0.22 && s.h < 3.6;
				const inCreekBank = s.fresh > 0.25 && s.swamp < 0.25 && s.h < 3.2;

				const pReed = ( inSwampBank && s.h < 1.35 ? 0.24 * s.swamp : inCreekBank && s.h < 1.1 ? 0.16 * s.fresh : 0 ) * qDensity;
				const pKnees = inSwampBank && s.h < 1.4 && patch > 0.42 ? 0.18 * s.swamp * qDensity : 0;
				const pCalamites = wetBank > 0.22 && s.h < 2.2 && s.slope < 0.38 ? wetBank * sstep( 0.30, 0.70, patch ) * 0.22 * qDensity : 0;

				// Dense overlapping tropical shrubs behind the beach & on swamp hummocks (Image 3 & Image 1!)
				const pShrub = (
					( inBeachJungle ? 0.38 * sstep( 0.22, 0.68, patch * 0.6 + micro * 0.4 ) : 0 ) +
					( inSwampBank && s.h > 0.25 ? 0.24 * s.swamp : 0 ) +
					( s.h > 2.2 && ! inBeachJungle ? ( 0.10 + sstep( 0.30, 0.70, patch * 0.65 + micro * 0.35 ) * 0.26 ) : 0 ) +
					( s.h > 3 && s.slope > 0.3 ? 0.12 * sstep( 0.25, 0.65, micro ) : 0 )
				) * ( 1 - sstep( 0.72, 1.05, s.slope ) ) * qDensity;

				// Lush woodland & beach-forest sword ferns (Image 3 & Image 6!)
				const pFern = (
					( inBeachJungle ? 0.36 * sstep( 0.20, 0.68, micro ) : 0 ) +
					( inCreekBank ? 0.44 * s.fresh : 0 ) +
					( inSwampBank ? 0.34 * s.swamp : 0 ) +
					( s.h > 2.5 && ! isCoastalBeach ? 0.08 + 0.26 * sstep( 0.26, 0.70, patch ) : 0 )
				) * ( 1 - sstep( 0.76, 1.05, s.slope ) ) * qDensity;

				const pSedge = (
					( wetBank > 0.14 && s.h < 3.6 ? 0.30 * wetBank : 0 ) +
					( isCoastalBeach && s.h >= 1.35 && s.h < 4.5 ? 0.28 : 0 ) +
					( s.h > 0.6 && s.slope < 0.9 ? 0.18 * sstep( 0.28, 0.70, micro ) : 0 )
				) * qDensity;

				// Mossy river/creek stones (Image 6!) & rocky headland boulders (Images 3/4/5!)
				const pBoulder = (
					( inCreekBank && s.h < 1.5 && micro > 0.56 ? 0.14 : 0 ) +
					( s.slope > 0.2 && patch > 0.5 ? 0.05 + 0.07 * sstep( 0.3, 0.8, s.slope ) : 0 ) +
					( s.h > 2.5 && s.slope > 0.12 && micro > 0.74 ? 0.035 : 0 ) +
					( s.h > 30 ? 0.03 * sstep( 30, 90, s.h ) : 0 ) +
					( inSwampBank && micro > 0.72 ? 0.045 : 0 )
				) * qDensity;

				// Mossy fallen logs in swamps, creeks & dense jungle floor
				const pLog = (
					( inSwampBank && patch > 0.60 ? 0.052 : 0 ) +
					( inCreekBank && patch > 0.64 ? 0.028 : 0 ) +
					( inBeachJungle && s.h < 4.5 && patch > 0.70 ? 0.020 : 0 )
				) * qDensity;

				const pCoconut = s.seaDist < 160 && s.h > 1.35 && s.h < 18 && s.slope < 0.28 && s.swamp < 0.1 && patch > 0.54
					? 0.042 * qDensity
					: 0;

				const roll = rand();
				let acc = 0;

				if ( roll < ( acc += pReed ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.78 + rand() * 0.58;
					this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.22 + rand() * 0.04, 0.14, 0.90 + rand() * 0.14 );
					this._pushRec( out[ 'reed' + v ], rx, s.h - 0.04, rz, sc * ( 0.88 + rand() * 0.24 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pKnees ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.70 + rand() * 0.55;
					this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.10, 0.08, 0.92 );
					this._pushRec( out[ 'knees' + v ], rx, s.h - 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pCalamites ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.78 + rand() * 0.55;
					this._euler.set( ( rand() - 0.5 ) * 0.06, rand() * TAU, ( rand() - 0.5 ) * 0.06 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.24 + rand() * 0.04, 0.14, 0.90 + rand() * 0.14 );
					this._pushRec( out[ 'calamites' + v ], rx, s.h - 0.06, rz, sc * ( 0.88 + rand() * 0.25 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pShrub ) ) {

					const v = ( rand() * 3 ) | 0;
					const sc = 0.62 + rand() * 0.82;
					this._euler.set( ( rand() - 0.5 ) * 0.1, rand() * TAU, ( rand() - 0.5 ) * 0.1 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.24 + rand() * 0.06, 0.14 + rand() * 0.10 + ( inSwampBank ? 0.1 : 0 ), ( 0.84 + rand() * 0.20 ) * ( inSwampBank ? 0.66 : 1 ) );
					this._pushRec( out[ 'shrub' + v ], rx, s.h - 0.10, rz, sc * ( 0.86 + rand() * 0.28 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pFern ) ) {

					const v = ( rand() * 3 ) | 0;
					const sc = 0.66 + rand() * 0.62;
					this._euler.set( ( rand() - 0.5 ) * 0.1, rand() * TAU, ( rand() - 0.5 ) * 0.1 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.25 + rand() * 0.04, inSwampBank ? 0.24 : 0.14, ( 0.88 + rand() * 0.18 ) * ( inSwampBank ? 0.66 : 1 ) );
					this._pushRec( out[ 'fern' + v ], rx, s.h - 0.05, rz, sc * ( 0.88 + rand() * 0.24 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pSedge ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.68 + rand() * 0.56;
					this._euler.set( ( rand() - 0.5 ) * 0.08, rand() * TAU, ( rand() - 0.5 ) * 0.08 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( isCoastalBeach ? 0.16 + rand() * 0.05 : 0.23 + rand() * 0.04, 0.14, 0.90 + rand() * 0.14 );
					this._pushRec( out[ 'sedge' + v ], rx, s.h - 0.04, rz, sc * ( 0.85 + rand() * 0.30 ), sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pBoulder ) ) {

					const v = ( rand() * 3 ) | 0;
					const sc = inCreekBank ? 0.42 + rand() * 0.68 : ( rand() < 0.22 ? 1.6 + rand() * 2.0 : 0.6 + rand() * 1.1 ) * ( 1 + sstep( 0.3, 0.8, s.slope ) * 0.5 );
					this._euler.set( ( rand() - 0.5 ) * 0.22, rand() * TAU, ( rand() - 0.5 ) * 0.22 );
					this._quat.setFromEuler( this._euler );
					const tc = rand() < 0.78 ? this._tint( 0.31, 0.28 + rand() * 0.1, 0.8 + rand() * 0.16 ) : this._tint( 0.12, 0.05, 0.86 + rand() * 0.18 );
					this._pushRec( out[ 'boulder' + v ], rx, s.h - 0.12 - s.slope * sc * 0.45, rz, sc * 0.82, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pLog ) ) {

					const v = rand() < 0.5 ? 0 : 1;
					const sc = 0.72 + rand() * 0.58;
					this._euler.set( ( rand() - 0.5 ) * 0.12, rand() * TAU, ( rand() - 0.5 ) * 0.12 );
					this._quat.setFromEuler( this._euler );
					const tc = this._tint( 0.15, 0.08, 0.88 + rand() * 0.16 );
					this._pushRec( out[ 'log' + v ], rx, s.h - 0.05, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				} else if ( roll < ( acc += pCoconut ) ) {

					const sc = 0.85 + rand() * 0.38;
					this._euler.set( ( rand() - 0.5 ) * 0.6, rand() * TAU, ( rand() - 0.5 ) * 0.6 );
					this._quat.setFromEuler( this._euler );
					const greenNut = rand() < 0.32;
					const tc = this._color.setRGB( greenNut ? 0.30 : 0.38, greenNut ? 0.42 : 0.27, greenNut ? 0.14 : 0.15, SRGBColorSpace );
					this._pushRec( out.coconut0, rx, s.h - 0.02, rz, sc, sc, this._quat, tc.r, tc.g, tc.b );
					any = true;

				}

			}

		}

		if ( ! any ) return { empty: true };
		const packed = { empty: false };
		for ( const k in out ) packed[ k ] = out[ k ].length ? new Float32Array( out[ k ] ) : null;
		return packed;

	}

	_put( layer, src, bx, bz ) {

		if ( ! src || ! layer ) return true;
		const count = src.length / FLORA_RECORD;
		if ( layer.n + count > layer.capacity ) return false;
		const dst = layer.data;
		const base = layer.n * FLORA_RECORD;
		dst.set( src, base );
		for ( let i = 0; i < count; i ++ ) {

			dst[ base + i * FLORA_RECORD ] += bx;
			dst[ base + i * FLORA_RECORD + 2 ] += bz;

		}
		layer.n += count;
		return true;

	}

	setHidden( hidden ) {

		const h = !! hidden;
		if ( this._hidden === h ) return;
		this._hidden = h;
		for ( const k in this.layers ) {

			const layer = this.layers[ k ];
			layer.mesh.visible = ! h && layer.n > 0;

		}

	}

	_uploadLayer( layer ) {

		layer.geometry.instanceCount = layer.n;
		layer.mesh.visible = ! this._hidden && layer.n > 0;
		if ( layer.n === 0 ) return;
		if ( Array.isArray( layer.buffer.updateRanges ) ) {

			layer.buffer.updateRanges.length = 0;
			layer.buffer.updateRanges.push( { start: 0, count: layer.n * FLORA_RECORD } );

		}
		layer.buffer.needsUpdate = true;

	}

	// Only the plants of `src` (one cell's records of one species variant) whose distance from the eye lies
	// in [ lo, hi ]. ex, ez: the eye relative to the cell's origin.
	_putRange( layer, src, bx, bz, ex, ez, lo, hi ) {

		const dst = layer.data, cap = layer.capacity;
		const count = src.length / FLORA_RECORD;
		let n = layer.n;
		for ( let i = 0; i < count && n < cap; i ++ ) {

			const s = i * FLORA_RECORD;
			const d = Math.hypot( src[ s ] - ex, src[ s + 2 ] - ez );
			if ( d < lo || d > hi ) continue;
			const o = n * FLORA_RECORD;
			for ( let j = 0; j < FLORA_RECORD; j ++ ) dst[ o + j ] = src[ s + j ];
			dst[ o ] += bx;
			dst[ o + 2 ] += bz;
			n ++;

		}
		layer.n = n;

	}

	// Hands one cell's records to every level of detail whose band (plus slack) the cell reaches into.
	_route( src, bands, dist, half, bx, bz, ex, ez ) {

		for ( const b of bands ) {

			const lo = b.from > 0 ? b.from - lodMargin( b.from ) : - 1;
			const hi = b.to < 1e8 ? b.to + lodMargin( b.to ) : Infinity;
			if ( dist + half < lo || dist - half > hi ) continue;
			if ( dist - half >= lo && dist + half <= hi ) this._put( b.layer, src, bx, bz );
			else this._putRange( b.layer, src, bx, bz, ex, ez, lo, hi );

		}

	}

	_rebuild( macro, vx, vz ) {

		const d = this.data, t = this.tier, L = this.layers;
		const CELL = macro ? MACRO_CELL : MICRO_CELL, radius = macro ? t.macroRadius : t.microRadius;
		const cells = macro ? this.macroCells : this.microCells;
		const ccx = macro ? this._macroCX : this._microCX, ccz = macro ? this._macroCZ : this._microCZ;
		const table = macro ? this.macroTable : this.microTable, keys = macro ? this.macroKeys : this.microKeys;
		for ( const k of keys ) L[ k ].n = 0;

		const n = Math.ceil( ( radius + CELL ) / CELL );
		const near = [];
		for ( let dz = - n; dz <= n; dz ++ ) {

			for ( let dx = - n; dx <= n; dx ++ ) {

				const cx = ccx + dx, cz = ccz + dz;
				const cell = cells.get( cx + ',' + cz );
				if ( ! cell || cell.empty ) continue;
				const dist = Math.hypot( ( cx + 0.5 ) * CELL - vx, ( cz + 0.5 ) * CELL - vz );
				if ( dist > radius + CELL * 0.75 ) continue;
				near.push( { cell, dist, bx: cx * CELL - d.offsetX, bz: cz * CELL - d.offsetZ, ex: vx - cx * CELL, ez: vz - cz * CELL } );

			}

		}
		// nearest cells first: when a mesh is full it is the farthest plants that go missing
		near.sort( ( a, b ) => a.dist - b.dist );
		const HALF = CELL * 0.7072;
		for ( const c of near ) {

			for ( const e of table ) {

				const src = c.cell[ e.key ];
				if ( src ) this._route( src, e.bands, c.dist, HALF, c.bx, c.bz, c.ex, c.ez );

			}

		}
		for ( const k of keys ) this._uploadLayer( L[ k ] );

	}

	_rebuildMacro( vx, vz ) {

		this._macroDirty = false;
		this._macroAtX = vx;
		this._macroAtZ = vz;
		this._rebuild( true, vx, vz );

	}

	_rebuildMicro( vx, vz ) {

		this._microDirty = false;
		this._microAtX = vx;
		this._microAtZ = vz;
		this._rebuild( false, vx, vz );

	}

	// triangles on screen right now, per mesh (tools / HUD)
	stats() {

		let tris = 0, plants = 0;
		for ( const k in this.layers ) {

			const l = this.layers[ k ];
			if ( ! l.mesh.visible ) continue;
			tris += l.n * l.tris;
			plants += l.n;

		}
		return { tris, plants, meshes: Object.keys( this.layers ).length };

	}

	warm( cameraPos, budgetMs = 130 ) {

		const fakeCam = { position: cameraPos, matrixWorld: { elements: [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 ] } };
		this.update( 0, fakeCam, false, budgetMs );

	}

	update( dt, camera, shifting = false, budgetMs = 2.0 ) {

		this.kit.update( dt, camera, this.data );

		if ( shifting || this._hidden ) return;

		const d = this.data, t = this.tier;
		const vx = camera.position.x + d.offsetX;
		const vz = camera.position.z + d.offsetZ;
		const offsetMoved = d.offsetX !== this._ox || d.offsetZ !== this._oz;
		if ( offsetMoved ) {

			this._ox = d.offsetX;
			this._oz = d.offsetZ;
			this._macroDirty = true;
			this._microDirty = true;

		}

		// Queue macro cells
		const mcx = Math.floor( vx / MACRO_CELL ), mcz = Math.floor( vz / MACRO_CELL );
		if ( mcx !== this._macroCX || mcz !== this._macroCZ ) {

			this._macroCX = mcx;
			this._macroCZ = mcz;
			this._macroDirty = true;
			const n = Math.ceil( ( t.macroRadius + MACRO_CELL ) / MACRO_CELL );
			this.macroQueue.length = 0;
			for ( let dz = - n; dz <= n; dz ++ ) {

				for ( let dx = - n; dx <= n; dx ++ ) {

					if ( Math.hypot( dx, dz ) * MACRO_CELL > t.macroRadius + MACRO_CELL ) continue;
					const key = ( mcx + dx ) + ',' + ( mcz + dz );
					if ( ! this.macroCells.has( key ) ) this.macroQueue.push( [ mcx + dx, mcz + dz, dx * dx + dz * dz ] );

				}

			}
			this.macroQueue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );
			if ( this.macroCells.size > 1400 ) {

				for ( const key of this.macroCells.keys() ) {

					const [ x, z ] = key.split( ',' ).map( Number );
					if ( Math.abs( x - mcx ) > n + 6 || Math.abs( z - mcz ) > n + 6 ) this.macroCells.delete( key );

				}

			}

		}

		// Queue micro cells
		const ucx = Math.floor( vx / MICRO_CELL ), ucz = Math.floor( vz / MICRO_CELL );
		if ( ucx !== this._microCX || ucz !== this._microCZ ) {

			this._microCX = ucx;
			this._microCZ = ucz;
			this._microDirty = true;
			const n = Math.ceil( ( t.microRadius + MICRO_CELL ) / MICRO_CELL );
			this.microQueue.length = 0;
			for ( let dz = - n; dz <= n; dz ++ ) {

				for ( let dx = - n; dx <= n; dx ++ ) {

					if ( Math.hypot( dx, dz ) * MICRO_CELL > t.microRadius + MICRO_CELL ) continue;
					const key = ( ucx + dx ) + ',' + ( ucz + dz );
					if ( ! this.microCells.has( key ) ) this.microQueue.push( [ ucx + dx, ucz + dz, dx * dx + dz * dz ] );

				}

			}
			this.microQueue.sort( ( a, b ) => a[ 2 ] - b[ 2 ] );
			if ( this.microCells.size > 900 ) {

				for ( const key of this.microCells.keys() ) {

					const [ x, z ] = key.split( ',' ).map( Number );
					if ( Math.abs( x - ucx ) > n + 6 || Math.abs( z - ucz ) > n + 6 ) this.microCells.delete( key );

				}

			}

		}

		const t0 = performance.now();
		while ( ( this.macroQueue.length || this.microQueue.length ) && performance.now() - t0 < budgetMs ) {

			if ( this.microQueue.length ) {

				const [ cx, cz ] = this.microQueue.shift();
				const cell = this._generateMicroCell( cx, cz );
				this.microCells.set( cx + ',' + cz, cell );
				if ( ! cell.empty ) this._microDirty = true;

			}
			if ( this.macroQueue.length && performance.now() - t0 < budgetMs ) {

				const [ cx, cz ] = this.macroQueue.shift();
				const cell = this._generateMacroCell( cx, cz );
				this.macroCells.set( cx + ',' + cz, cell );
				if ( ! cell.empty ) this._macroDirty = true;

			}

		}

		// the level-of-detail lists carry slack for REBUILD_STEP metres of travel: refresh them in time
		if ( Math.hypot( vx - this._macroAtX, vz - this._macroAtZ ) > REBUILD_STEP ) this._macroDirty = true;
		if ( Math.hypot( vx - this._microAtX, vz - this._microAtZ ) > REBUILD_STEP ) this._microDirty = true;

		this._tick = ( this._tick + 1 ) & 3;
		if ( this._macroDirty && ( ! this.macroQueue.length || this._tick === 0 || offsetMoved ) ) this._rebuildMacro( vx, vz );
		if ( this._microDirty && ( ! this.microQueue.length || this._tick === 2 || offsetMoved ) ) this._rebuildMicro( vx, vz );

	}

}
