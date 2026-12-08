			`the kelp under the waves (the plants' own shader code, ${ KS.KELP_SEA_K } trains of ${ Sea.SEA_N }): ${ kN } points of plants in 4 .. 48 m of water, clear day to storm x 2.5 — none above the drawn surface (the closest ${ kMin.toFixed( 2 ) } m under it: ${ kWorst }), none under its own bed, zero crest stretch (${ ( kStretch * 1000 ).toFixed( 2 ) } mm max); by sea state the closest is ${ kBy.join( " / " ) } m; crowns trail up to ${ kMoved.toFixed( 1 ) } m along troughs while the holdfasts stay put (${ ( kRoot * 100 ).toFixed( 1 ) } cm at most). Held under the still water line as before, ${ kOld } of them (${ ( kOld / kN * 100 ).toFixed( 0 ) } %) stood out of the sea` );
		// (h) inextensibility: differential arc length ||dP/ds|| along near-surface stems stays unit-speed (no stretching or shrinking)
		let aMin = 1e9, aMax = 0, aSum = 0, aCnt = 0;
		for ( const [ st, h ] of [ [ 0, 1 ], [ 0.5, 1 ], [ 1, 1 ], [ 1, 2.5 ] ] ) {
			setSea( st, h ); water._advance( 1.9 );
			const ap = [], ds = 0.08;
			for ( const depth of [ 4, 7, 11, 16, 24, 36 ] ) for ( let n = 0; n < 3; n ++ ) {
				const a = ( ap.length * 1.73 ) % 6.283, r = 60 + n * 75, x = 2800 + Math.cos( a ) * r, z = - 1900 + Math.sin( a ) * r;
				for ( const off of [ 0.35, 1.1, 2.4 ] ) {
					const s = Math.max( 0.1, depth - 0.18 - off );
					ap.push( [ x, s - depth, z, - depth ], [ x, s + ds - depth, z, - depth ] );
				}
			}
			GU.fill( 0 ); water.kelpSea( GU, 68, KS.KELP_SEA_K ); GU[ KS.KELP_UB_FLOATS - 2 ] = 0;
			const aOut = new Float32Array( ap.length * 3 );
			kexec.dispatchWorkgroups( 'kelp', [ ap.length, 1, 1 ], { 0: { 0: GU, 1: Float32Array.from( ap.flat() ), 2: aOut } } );
			for ( let i = 0; i < ap.length; i += 2 ) {
				const l = Math.hypot( aOut[ ( i + 1 ) * 3 ] - aOut[ i * 3 ], aOut[ ( i + 1 ) * 3 + 1 ] - aOut[ i * 3 + 1 ], aOut[ ( i + 1 ) * 3 + 2 ] - aOut[ i * 3 + 2 ] ) / ds;
				aMin = Math.min( aMin, l ); aMax = Math.max( aMax, l ); aSum += Math.abs( l - 1 ); aCnt ++;
			}
		}
		check( aMax <= 1.005 && aMin >= 0.88 && aSum / aCnt < 0.005,
			`kelp arc-length preservation (||dP/ds|| across ${ aCnt } near-surface pairs, clear to storm x 2.5): min ${ aMin.toFixed( 4 ) }x, max ${ aMax.toFixed( 4 ) }x, mean |err| ${ ( aSum / aCnt * 100 ).toFixed( 3 ) } %` );
	}
} catch ( e ) { failed ++; console.error( 'FAIL frames: ' + ( e.stack || e.message ).split( '\n' ).slice( 0, 5 ).join( ' | ' ) ); }
console.log( failed ? `\n${ failed } FAILED` : '\nall water checks passed' );
process.exit( failed ? 1 : 0 );
