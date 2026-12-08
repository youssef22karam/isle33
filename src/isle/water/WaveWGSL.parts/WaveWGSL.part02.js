			let sbU = pow( 1.0 - sat( ( RhU + 0.3 ) / max( RhMax, 1e-3 ) ), 0.625 );
			let age = max( tj - ( SHORE_UP + SHORE_DOWN * sbU ), 0.0 ) * Tp;
			wet = max( wet, exp( -age / water.shoreD.y ) * kept );
			gloss = max( gloss, exp( -age / 3.5 ) * kept );
			mark = max( mark, ( line * exp( -sinceTop / 7.0 ) + 0.4 * exp( -age / 3.0 ) ) * strand );
		}
		// the furthest this wave has been so far
		over = max( over, select( Rt, RtMax, tj > SHORE_UP ) );
	}
	o.tau = tau;
	o.wet = wet;
	o.gloss = gloss;
	o.mark = mark;
	if ( front > 0.0 ) {
		// a thin sheet, a few centimetres, thickening behind its leading edge
		let raw = min( front * 0.3, max( front - 0.1, 0.0 ) * ( SHORE_SLOPE * 0.22 ) + 0.03 );
		var t = min( raw, front * 0.08 );
		// the draining sheet has no rounded front: it thins out and breaks up where the sand drains faster
		// (only up the beach: from a hand's breadth below the still water line down, the film stays whole)
		let backwash = smoothstep( 0.32, 0.46, tau ) * smoothstep( -1.0, 0.5, hRaw );
		if ( backwash > 0.0 && front < 3.0 ) {
			front += ( perlin2( pv * 1.1 ) * 0.35 + perlin2( pv * 3.7 + vec2f( 5.3, 1.9 ) ) * 0.15 ) * backwash;
			t = min( raw, front * mix( 0.08, 0.025, backwash ) );
		}
		o.thick = max( t, 0.0 );
		// the foam riding the front: a dense bead right at the edge while the sheet runs up, a thinning lace
		// behind it; weaker in the backwash (it sinks into the sand). Patchy along the front, not a white rope.
		let uprush = 1.0 - smoothstep( 0.32, 0.46, tau );
		let bead = smoothstep( -0.01, 0.05, front ) * ( 1.0 - smoothstep( 0.12, 0.6, front ) );
		let lace = smoothstep( -0.01, 0.25, front ) * ( 1.0 - smoothstep( 0.3, 2.2, front ) );
		let edgePatch = smoothstep( -0.45, 0.55, perlin2( pv * 0.42 ) ) * 0.7 + smoothstep( -0.3, 0.6, perlin2( pv * 1.7 + vec2f( 3.1, 7.7 ) ) ) * 0.3;
		o.foam = ( bead * mix( 0.45, 1.1, uprush ) * mix( 0.35, 1.0, edgePatch ) + lace * mix( 0.12, 0.4, uprush ) * edgePatch ) * smoothstep( 0.35, 1.35, rt0 );
	}
	o.front = front;
	return o;
}
`;
