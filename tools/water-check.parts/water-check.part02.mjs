	water.setShoreField( field );
	// a storm, from the beach: the stand-in sheet, the swash and the trail, through the real renderers
	setSea( 1, 1.6 );
	for ( const [ name, x, y, z ] of [ [ 'a storm from the beach', 0, 2.2, 352 ], [ 'a storm from the surf', 0, 3, 420 ] ] ) {
		device.pushErrorScope( 'validation' );
		let thrown = null, eye = null;
		try {
			GPU.beginFrame();
			G.time.value += 1 / 60;
			camera.position.set( x, y, z );
			camera.lookAt( 0, 0, 900 );
			camera.updateMatrixWorld();
			eye = water.update( 1 / 60, camera );
			G.cameraUnderwater.value = eye.under ? 1 : 0;
			G.cameraWaterHeight.value = eye.surface;
			setFrameCamera( camera, W, H );
			real.render();
			present.update( 1 / 60, eye, camera, W, H );
			present.render( out.view() );
			GPU.submit();
			await GPU.pipelinesReady();
			await device.queue.onSubmittedWorkDone();
		} catch ( e ) { thrown = e; }
		const scope = await device.popErrorScope();
		check( ! thrown && ! scope && eye && Number.isFinite( eye.surface ), `frame: ${ name }${ thrown ? ' ' + thrown.message.slice( 0, 300 ) : scope ? ' ' + scope.message.slice( 0, 600 ) : ` (surface ${ eye.surface.toFixed( 2 ) } m, Hs ${ water.seaHs.toFixed( 1 ) } m, breakers ${ water.stats().breaker.toFixed( 1 ) } m)` }` );
	}
	// -------------------------------------------------------------------------------------------- pictures
	// Given an outDir: the surface as the processor's copy has it (proved equal to the shader's below), drawn over
	// a smooth made-up island with a scalloped shore — from above across a beach, and side-on through the surf.
	if ( outDir ) {
		const isle = {
			res: 64, size: 2048, texel: 32, origin: - 1024, offsetX: 256 * 157, offsetZ: - 256 * 273, fLevel: new Float32Array( 1 ), // (far from the world's origin)
			heightAt( x, z ) {
				const r = Math.hypot( x, z ), th = Math.atan2( z, x ), rs = 300 + 22 * Math.sin( th * 5 + 0.6 ) + 9 * Math.sin( th * 11 );
				const d = r - rs; // metres seaward of the shoreline
				return d < 0 ? Math.min( - d * 0.066, 14 ) : - Math.min( d * 0.045 + d * d * 0.00012, 46 );
			},
		};
		const keepData = water.data, keepField = water.shoreField;
		water.data = isle;
		water.setShoreField( Sea.prepareShoreField( computeShoreField( isle, { res: 512, swellDir: [ - 0.12, - 1 ] } ) ) );
		const o = {};
		const topView = ( name, st, h, t ) => {
			setSea( st, h );
			for ( let i = 0; i < t; i ++ ) water._advance( 0.5 );
			const Wp = 520, x0 = - 230, z0 = 255, span = 460, img = new Uint8Array( Wp * Wp * 3 ), L = [ 0.5, 0.62, 0.6 ];
			for ( let j = 0; j < Wp; j ++ ) for ( let i = 0; i < Wp; i ++ ) {
				const x = x0 + ( i + 0.5 ) / Wp * span, z = z0 + ( Wp - 1 - j + 0.5 ) / Wp * span, sf = water.surfaceAt( x, z, o ), q = ( j * Wp + i ) * 3;
				if ( sf.depth <= 0 ) { const g = 150 + Math.min( 60, - sf.depth * 22 ); img[ q ] = g + 40; img[ q + 1 ] = g + 22; img[ q + 2 ] = g - 30; continue; }
				const ny = Math.sqrt( Math.max( 1 - sf.nx * sf.nx - sf.nz * sf.nz, 0 ) ), lit = Math.max( 0, sf.nx * L[ 0 ] + ny * L[ 1 ] + sf.nz * L[ 2 ] );
				const shade = 0.25 + 1.25 * Math.pow( lit, 3 ), shallow = Math.exp( - sf.depth / 3 );
				img[ q ] = Math.min( 255, ( 12 + 120 * shallow ) * shade ); img[ q + 1 ] = Math.min( 255, ( 70 + 110 * shallow ) * shade ); img[ q + 2 ] = Math.min( 255, ( 120 + 60 * shallow ) * shade );
			}
			writeFileSync( join( outDir, name + '.png' ), png( img, Wp, Wp ) );
		};
		topView( 'waves-clear', 0, 1, 40 );
		topView( 'waves-storm', 1, 1, 40 );
		// side-on: 30 m of beach and 260 m of sea along +z at x = 20; 1 px = 0.3 m across, 0.05 m up (6x exaggerated)
		const section = ( name, st, h ) => {
			setSea( st, h );
			for ( let i = 0; i < 37; i ++ ) water._advance( 0.5 );
			const Ws = 960, Hs = 330, rows = 3, img = new Uint8Array( Ws * Hs * rows * 3 ), xs = 20, top = 6.5, zShore = ( () => { let z = 250; while ( isle.heightAt( xs, z ) > 0 ) z += 0.05; return z; } )();
			for ( let r = 0; r < rows; r ++ ) {
				for ( let i = 0; i < Ws; i ++ ) {
					const z = zShore - 30 + i * 0.3, sf = water.surfaceAt( xs, z, o ), bed = isle.heightAt( xs, z ), surf = sf.depth > 0 ? sf.height : - 1e9;
					for ( let j = 0; j < Hs; j ++ ) {
						const y = top - j * 0.05, q = ( ( r * Hs + j ) * Ws + i ) * 3;
						let c = [ 232, 240, 246 ];
						if ( y < bed ) c = [ 205, 180, 120 ]; else if ( y < surf ) c = [ 40, 120, 170 ];
						if ( Math.abs( y ) < 0.026 && y >= bed ) c = [ 150, 160, 170 ];
						if ( Math.abs( y - surf ) < 0.06 ) c = [ 10, 40, 80 ];
						img[ q ] = c[ 0 ]; img[ q + 1 ] = c[ 1 ]; img[ q + 2 ] = c[ 2 ];
					}
				}
				for ( let i = 0; i < 5; i ++ ) water._advance( 0.5 ); // 2.5 s between the rows
			}
			writeFileSync( join( outDir, name + '.png' ), png( img, Ws, Hs * rows ) );
		};
		section( 'surf-section-clear', 0, 1 );
		section( 'surf-section-storm', 1, 1 );
		console.log( 'pictures: waves-clear, waves-storm, surf-section-clear, surf-section-storm (.png) in ' + outDir );
		water.data = keepData;
		water.setShoreField( keepField );
	}
	// -------------------------------------------------------------------------------------------- 5. the shader itself
	// Dawn's null backend does not run shaders. wgsl_reflect's interpreter does (npm i --no-save wgsl_reflect):
	// the wave module's own WGSL, fed the very uniform block the page uploads, is executed here on the processor
	// and held against the processor's copy, against finite differences, and against itself over time.
	let WR = null;
	for ( const p of [ process.env.WGSL_REFLECT_NODE, join( root, 'node_modules/wgsl_reflect/wgsl_reflect.module.js' ) ].filter( Boolean ) ) {
		try { WR = await import( pathToFileURL( p ).href ); break; } catch ( e ) { /* next */ }
	}
	if ( ! WR ) console.log( 'skip the shader on the processor (npm i --no-save wgsl_reflect)' );
	if ( WR && ! process.env.WATER_CHECK_QUICK ) {
		const { WAVES_WGSL } = await import( src( 'water/WaveWGSL.js' ) );
		const NOUT = 24;
		const code = `
${ water.params.wgsl }
@group(0) @binding(0) var<uniform> water: ${ water.params.structName };
struct FrameU { seaLevel: f32, time: f32 }
@group(0) @binding(1) var<uniform> frame: FrameU;
@group(0) @binding(2) var<storage, read> shoreTex: array<vec4f>;
@group(0) @binding(3) var<storage, read> heightTex: array<f32>;
@group(0) @binding(4) var<storage, read> qIn: array<vec4f>;
@group(0) @binding(5) var<storage, read_write> qOut: array<f32>;
const PI: f32 = 3.14159265;
fn sat( x: f32 ) -> f32 { return clamp( x, 0.0, 1.0 ); }
fn perlin2( p: vec2f ) -> f32 { return sin( p.x * 1.3 + 0.4 ) * cos( p.y * 1.7 + 1.1 ) * 0.6; }
fn shoreTexel( i: vec2i ) -> vec4f { return shoreTex[ u32( i.y ) * ${ field.res }u + u32( i.x ) ]; }
fn terrainShoreSample( xz: vec2f ) -> vec4f {
	let f = ( xz - vec2f( ${ origin }.0 ) ) / ${ size }.0 * ${ field.res }.0 - 0.5;
	let fc = clamp( f, vec2f( 0.0 ), vec2f( ${ field.res }.0 - 1.001 ) );
	let ii = vec2i( floor( fc ) );
	let t = fract( fc );
	return mix( mix( shoreTexel( ii ), shoreTexel( ii + vec2i( 1, 0 ) ), t.x ), mix( shoreTexel( ii + vec2i( 0, 1 ) ), shoreTexel( ii + vec2i( 1, 1 ) ), t.x ), t.y );
}
fn terrainHeightAt( xz: vec2f ) -> f32 {
	let i = clamp( vec2i( floor( ( xz - vec2f( ${ origin }.0 ) ) / ${ texel }.0 ) ), vec2i( 0 ), vec2i( ${ res - 1 } ) );
	return heightTex[ u32( i.y ) * ${ res }u + u32( i.x ) ];
}
${ WAVES_WGSL }
@compute @workgroup_size(1) fn waves( @builtin(global_invocation_id) id: vec3u ) {
	let q = qIn[ id.x ];
	let o = id.x * ${ NOUT }u;
	let d = seaDisplace( q.xy, q.z, 0.01 );
	let s = seaSurface( q.xy, q.z, 0.001 );
	let w = shoreWave( q.xy, q.z, true );
	qOut[ o ] = d.x; qOut[ o + 1u ] = d.y; qOut[ o + 2u ] = d.z;
	qOut[ o + 3u ] = s.slope.x; qOut[ o + 4u ] = s.slope.y; qOut[ o + 5u ] = s.jac; qOut[ o + 6u ] = s.height; qOut[ o + 7u ] = s.lost;
	qOut[ o + 8u ] = w.x; qOut[ o + 9u ] = w.y; qOut[ o + 10u ] = w.env; qOut[ o + 11u ] = w.slope; qOut[ o + 12u ] = w.foam; qOut[ o + 13u ] = w.trail;
	qOut[ o + 14u ] = w.dir.x; qOut[ o + 15u ] = w.dir.y; qOut[ o + 16u ] = w.face; qOut[ o + 17u ] = w.u; qOut[ o + 18u ] = w.lam;
	qOut[ o + 19u ] = seaTroughFloor( d.y + w.y, q.z );
}
@compute @workgroup_size(1) fn swash( @builtin(global_invocation_id) id: vec3u ) {
	let q = qIn[ id.x ];
	let o = id.x * ${ NOUT }u;
	let r = shoreSwashAt( q.xy, q.w );
	qOut[ o ] = r.thick; qOut[ o + 1u ] = r.front; qOut[ o + 2u ] = r.tau; qOut[ o + 3u ] = r.foam; qOut[ o + 4u ] = r.wet; qOut[ o + 5u ] = r.gloss; qOut[ o + 6u ] = r.mark;
}
@compute @workgroup_size(1) fn split( @builtin(global_invocation_id) id: vec3u ) {
	// q = ( x, z, depth, the mesh's vertex spacing there )
	let q = qIn[ id.x ];
	let o = id.x * ${ NOUT }u;
	let d = seaDisplace( q.xy, q.z, q.w );
	let s = seaSurface( q.xy, q.z, 0.001 );
	let v = seaDisplaceV( q.xy, q.z, q.w );
	let t = seaSurfaceF( q.xy, q.z, 0.001, q.w, v.h, v.s, v.lim );
	qOut[ o ] = d.x; qOut[ o + 1u ] = d.y; qOut[ o + 2u ] = d.z;
	qOut[ o + 3u ] = v.d.x; qOut[ o + 4u ] = v.d.y; qOut[ o + 5u ] = v.d.z;
	qOut[ o + 6u ] = s.slope.x; qOut[ o + 7u ] = s.slope.y; qOut[ o + 8u ] = s.jac;
	qOut[ o + 9u ] = t.slope.x; qOut[ o + 10u ] = t.slope.y; qOut[ o + 11u ] = t.jac;
	// how much of the slope the mesh carried there
	qOut[ o + 12u ] = length( v.h );
	// a mesh too coarse to carry anything: the pixels' share is then all of seaSurface, at any pixel footprint
	let s2 = seaSurface( q.xy, q.z, q.w * 0.7 );
	let v2 = seaDisplaceV( q.xy, q.z, 1e5 );
	let t2 = seaSurfaceF( q.xy, q.z, q.w * 0.7, 1e5, v2.h, v2.s, v2.lim );
	qOut[ o + 15u ] = s2.slope.x - t2.slope.x; qOut[ o + 16u ] = s2.slope.y - t2.slope.y; qOut[ o + 17u ] = s2.jac - t2.jac; qOut[ o + 18u ] = s2.lost - t2.lost;
	qOut[ o + 19u ] = length( v2.h ) + length( v2.s );
	// the run-up of a wave of amplitude q.w
	qOut[ o + 20u ] = shoreRunup( q.w );
}
`;
		const exec = new WR.WgslExec( new WR.WgslParser().parse( code ) );
		const frameU = new Float32Array( [ 0, 12.5, 0, 0 ] );
		const heightsF = Float32Array.from( heights );
		const run = ( kernel, pts ) => {
			water._advance( 0 );
			water.params._pack();
			const qIn = Float32Array.from( pts.flat() ), qOut = new Float32Array( pts.length * NOUT );
			exec.dispatchWorkgroups( kernel, [ pts.length, 1, 1 ], { 0: { 0: new Float32Array( water.params.data.slice( 0 ) ), 1: frameU, 2: field.data, 3: heightsF, 4: qIn, 5: qOut } } );
			return ( i, k ) => qOut[ i * NOUT + k ];
		};
		const ss = Sea.sstep, cl = Sea.clamp, wrapO = ( v ) => v - 32768 * Math.round( v / 32768 );
		// the processor's forward copies of the two displacements (WaterSheets solves them backward)
		const seaFwd = ( x, z, depth ) => {
			const Wv = water.wave; let sumA = 0, dx = 0, dy = 0, dz = 0;
			for ( let i = 0; i < Sea.SEA_N; i ++ ) {
				const att = ss( 0, Sea.SEA_WAVES[ i ].shoalDepth, depth ), th = Wv.kx[ i ] * x + Wv.kz[ i ] * z + Wv.ph[ i ], sn = Math.sin( th ) * Wv.ck[ i ] * att;
				dx -= Wv.kx[ i ] * sn; dz -= Wv.kz[ i ] * sn; dy += Wv.a[ i ] * Math.cos( th ) * att; sumA += Wv.a[ i ] * att;
			}
			const lim = Math.min( 1, Sea.SEA_TROUGH_SHARE * Math.max( depth, 0 ) / ( sumA + 1e-3 ) );
			return [ dx * lim, dy * lim, dz * lim ];
		};
		const shoreFwd = ( x, z, depth ) => {
			const sh = Sea.sampleShoreField( field, x, z, {} );
			if ( depth >= 26 || depth <= - 0.25 || ! sh.valid || sh.exposure < 1e-4 ) return null;
			const env = ( 1 - ss( 13, 26, depth ) ) * ss( - 0.25, 0.05, depth ) * cl( sh.exposure * 1.4, 0, 1 );
			if ( env <= 0 ) return null;
			const dx = sh.dx / sh.exposure, dz = sh.dz / sh.exposure, P = water._shoreP, SH = water.shoreState;
			const along = ( x + wrapO( data.offsetX ) ) * - Math.sin( water.swellAngle ) + ( z + wrapO( data.offsetZ ) ) * Math.cos( water.swellAngle );
			const lam = Math.sqrt( cl( depth, 0.3, 25 ) * 9.81 ) * P, sPh = water._phi - sh.T / P + Sea.shoreWobble( along ), m = Math.floor( sPh + 0.5 ), u = sPh - m;
			const S = { amplitude: water.surfAmp, variation: SH.variation.value, gamma: SH.gamma.value, breakSpan: SH.breakSpan.value };
			const A0 = Sea.shoreWaveAmp( m, along, S ), An = Sea.shoreWaveAmp( m + Math.sign( u ), along, S ), A = A0 + ( An - A0 ) * ss( 0.32, 0.5, Math.abs( u ) ) * 0.5;
			const dc = - data.heightAt( x + dx * u * lam, z + dz * u * lam ), dB = dc + ( depth - dc ) * ss( 0.3, 0.5, Math.abs( u ) );
			const pr = Sea.shoreProfile( u, lam, Sea.shoreBreak( A, dB, S, {} ), SH.curl.value, {} );
			return { x: pr.x * env, y: pr.y * env, u, env };
		};
		setSea( 0.6, 1.2 );
		for ( let t = 0; t < 40; t ++ ) water._advance( 0.37 );
		// (a) the trains and the shore wave: the shader against the processor, over the sea round the island
		const pts = [];
		for ( let i = 0; i < 160; i ++ ) { const a = i * 2.399, r = 361.5 + ( i * 37.7 ) % 560, x = Math.cos( a ) * r, z = Math.sin( a ) * r; pts.push( [ x, z, - data.heightAt( x, z ) + ( i % 7 === 0 ? 200 : 0 ), 0 ] ); }
		let g = run( 'waves', pts ), eSea = 0, eShore = 0, nShore = 0, bad = 0, eFloor = 0;
		pts.forEach( ( q, i ) => {
			const d = seaFwd( q[ 0 ], q[ 1 ], q[ 2 ] );
			eSea = Math.max( eSea, Math.abs( d[ 0 ] - g( i, 0 ) ), Math.abs( d[ 1 ] - g( i, 1 ) ), Math.abs( d[ 2 ] - g( i, 2 ) ) );
			for ( let k = 0; k < 20; k ++ ) if ( ! Number.isFinite( g( i, k ) ) ) bad ++;
			const w = shoreFwd( q[ 0 ], q[ 1 ], q[ 2 ] );
			if ( w ) {
				nShore ++;
				// (a 32-bit clock against a 64-bit one: skip the instants a parcel sits on a phase seam)
				if ( Math.abs( Math.abs( w.u ) - 0.5 ) > 0.01 && Math.abs( w.u + 0.09 ) > 0.004 ) eShore = Math.max( eShore, Math.abs( w.x - g( i, 8 ) ), Math.abs( w.y - g( i, 9 ) ) );
			}
			if ( q[ 2 ] > 1.6 ) eFloor = Math.max( eFloor, - g( i, 19 ) / q[ 2 ] );
		} );
		check( bad === 0 && eSea < 2e-3 && nShore > 40 && eShore < 0.03 && eFloor <= 0.8001, `shader = processor: the trains to ${ ( eSea * 1000 ).toFixed( 2 ) } mm, the shore wave to ${ ( eShore * 1000 ).toFixed( 1 ) } mm at ${ nShore } places; deepest trough takes ${ ( eFloor * 100 ).toFixed( 0 ) } % of the depth` );
		// (b) the normals: the shader's analytic slopes against finite differences of its own displaced surface
		const e = 0.05, base = [], nPts = 60;
		for ( let i = 0; i < nPts; i ++ ) { const x = 2000 + i * 61.3, z = - 900 + i * 17.9; base.push( [ x, z, 300, 0 ], [ x + e, z, 300, 0 ], [ x, z + e, 300, 0 ] ); }
		g = run( 'waves', base );
		let eN = 0, sN = 0, jMin = 1e9, jMax = - 1e9;
		for ( let i = 0; i < nPts; i ++ ) {
			const P = ( k ) => [ base[ i * 3 + k ][ 0 ] + g( i * 3 + k, 0 ), g( i * 3 + k, 1 ), base[ i * 3 + k ][ 1 ] + g( i * 3 + k, 2 ) ];
			const p0 = P( 0 ), px = P( 1 ), pz = P( 2 ), tx = px.map( ( v, k ) => v - p0[ k ] ), tz = pz.map( ( v, k ) => v - p0[ k ] );
			const n = [ tz[ 1 ] * tx[ 2 ] - tz[ 2 ] * tx[ 1 ], tz[ 2 ] * tx[ 0 ] - tz[ 0 ] * tx[ 2 ], tz[ 0 ] * tx[ 1 ] - tz[ 1 ] * tx[ 0 ] ];
			const fx = - n[ 0 ] / n[ 1 ], fz = - n[ 2 ] / n[ 1 ];
			eN = Math.max( eN, Math.abs( fx - g( i * 3, 3 ) ), Math.abs( fz - g( i * 3, 4 ) ) );
			sN = Math.max( sN, Math.hypot( fx, fz ) );
			jMin = Math.min( jMin, g( i * 3, 5 ) ); jMax = Math.max( jMax, g( i * 3, 5 ) );
		}
		check( eN < 0.02 && sN > 0.05, `the trains' analytic normal is the displaced surface's own: slopes up to ${ sN.toFixed( 2 ) } agree to ${ eN.toFixed( 4 ) }; Jacobian ${ jMin.toFixed( 2 ) } .. ${ jMax.toFixed( 2 ) }` );
		// (c) the shore wave's slope has the sign of the surface it draws (uphill toward the crest)
		const line = [];
		for ( let k = 0; k < 420; k ++ ) { const z = 362 + k * 0.2; line.push( [ 3, z, ( z - 360 ) * 0.05, 0 ] ); }
		g = run( 'waves', line );
		let agree = 0, steep = 0, foamMax = 0, trailMax = 0, yTop = - 1e9, yBot = 1e9;
		for ( let k = 1; k < line.length - 1; k ++ ) {
			// the next parcel SHOREWARD is the one before (dir points at the beach: -z here)
			const run1 = ( line[ k - 1 ][ 1 ] - line[ k ][ 1 ] ) * g( k, 15 ) + ( g( k - 1, 8 ) - g( k, 8 ) ), rise = g( k - 1, 9 ) - g( k, 9 );
			if ( Math.abs( rise ) > 0.004 && run1 > 0.02 && g( k, 10 ) > 0.5 && Math.abs( g( k, 11 ) ) > 0.03 ) { steep ++; if ( Math.sign( rise / run1 ) === Math.sign( g( k, 11 ) ) ) agree ++; }
			foamMax = Math.max( foamMax, g( k, 12 ) ); trailMax = Math.max( trailMax, g( k, 13 ) ); yTop = Math.max( yTop, g( k, 9 ) ); yBot = Math.min( yBot, g( k, 9 ) );
		}
		check( steep > 20 && agree / steep > 0.93 && trailMax > 0.1, `the shore wave across the surf zone: crest +${ yTop.toFixed( 2 ) } m, trough ${ yBot.toFixed( 2 ) } m, slope sign right at ${ agree } of ${ steep } places, whitewater ${ foamMax.toFixed( 2 ) }, lace ${ trailMax.toFixed( 2 ) }` );
		// (d) the swash and the trail on the beach, over three waves: nothing appears or vanishes in one step
		setSea( 0, 1 );
		const beach = [];
		for ( let k = 0; k < 14; k ++ ) { const y = - 0.3 + k * 0.14; beach.push( [ 3, 360 - y / 0.05, 0, y ] ); }
		let prev = null, jump = [ 0, 0, 0, 0 ], dry = 0, fade = 0, ghost = 0, edge = 0, top = - 1, wetTop = - 1, markMax = 0, foamTop = 0, badS = 0, minLow = 1e9, cov = 0, steps = 0;
		for ( let t = 0; t < 290; t ++ ) {
			water._advance( 0.1 );
			const gs = run( 'swash', beach ), cur = beach.map( ( q, i ) => [ gs( i, 0 ), gs( i, 4 ), gs( i, 6 ), gs( i, 3 ), gs( i, 1 ) ] );
			cur.forEach( ( v, i ) => {
				if ( ! v.every( Number.isFinite ) || v[ 0 ] < 0 || v[ 1 ] < 0 || v[ 1 ] > 1.0001 ) badS ++;
				if ( v[ 0 ] > 0.002 ) { top = Math.max( top, beach[ i ][ 3 ] ); cov ++; }
				if ( v[ 1 ] > 0.3 ) wetTop = Math.max( wetTop, beach[ i ][ 3 ] );
				markMax = Math.max( markMax, v[ 2 ] ); foamTop = Math.max( foamTop, v[ 3 ] );
				if ( beach[ i ][ 3 ] < - 0.08 ) minLow = Math.min( minLow, v[ 0 ] );
				if ( prev ) {
					const q = prev[ i ];
					for ( let k = 0; k < 4; k ++ ) jump[ k ] = Math.max( jump[ k ], Math.abs( v[ k ] - q[ k ] ) );
					dry = Math.max( dry, q[ 1 ] - v[ 1 ] ); // wet sand going dry at once
					fade = Math.max( fade, q[ 2 ] - v[ 2 ] ); // stranded foam vanishing at once
					if ( v[ 4 ] <= 0 && q[ 4 ] <= 0 ) ghost = Math.max( ghost, v[ 1 ] - q[ 1 ], v[ 2 ] - q[ 2 ] ); // wet or foam where the sheet has not just been
					if ( q[ 4 ] > 0 && v[ 4 ] <= 0 ) edge = Math.max( edge, Math.abs( v[ 2 ] - q[ 2 ] ) ); // stranded foam as the draining sheet's edge passes (an uprush hides what it runs over)
				}
			} );
			prev = cur; steps ++;
		}
		check( badS === 0 && top > 0.04 && wetTop >= top && minLow > 0.025 && jump[ 0 ] < 0.06 && dry < 0.08 && ghost < 0.05 && edge < 0.2 && cov < steps * beach.length * 0.8,
			`the swash over ${ ( steps * 0.1 / water._shoreP ).toFixed( 1 ) } waves: runs ${ top.toFixed( 2 ) } m up the sand, leaves it wet to ${ wetTop.toFixed( 2 ) } m, foam at its edge ${ foamTop.toFixed( 2 ) }, stranded ${ markMax.toFixed( 2 ) }; never thinner than ${ ( minLow * 100 ).toFixed( 1 ) } cm below the still water line. In 0.1 s: the film changes ${ ( jump[ 0 ] * 100 ).toFixed( 1 ) } cm at most, wet sand dries ${ dry.toFixed( 3 ) }, stranded foam changes ${ edge.toFixed( 3 ) } as the draining sheet's edge passes, nothing appears where the sheet has not been (${ ghost.toFixed( 3 ) })` );
		// (e) the surface shared out between the mesh and the pixels (seaDisplaceV + seaSurfaceF: what the sheets draw
		// with) is seaSurface's own, whatever the mesh's spacing: the same parcel, the same slope, the same Jacobian
		setSea( 0.6, 1.2 );
		for ( let t = 0; t < 10; t ++ ) water._advance( 0.37 );
		const sp = [];
		for ( let i = 0; i < 140; i ++ ) sp.push( [ 1500 + i * 53.7, - 700 + i * 29.3, i % 5 === 0 ? 9 + i * 0.1 : 300, 0.05 * Math.pow( 1.09, i ) ] );
		g = run( 'split', sp );
		let eD = 0, eS = 0, eJ = 0, eF = 0, eR = 0, carried = 0, left = 0, badE = 0;
		sp.forEach( ( q, i ) => {
			for ( let k = 0; k < 21; k ++ ) if ( ! Number.isFinite( g( i, k ) ) ) badE ++;
			eD = Math.max( eD, Math.abs( g( i, 0 ) - g( i, 3 ) ), Math.abs( g( i, 1 ) - g( i, 4 ) ), Math.abs( g( i, 2 ) - g( i, 5 ) ) );
			eS = Math.max( eS, Math.abs( g( i, 6 ) - g( i, 9 ) ), Math.abs( g( i, 7 ) - g( i, 10 ) ) );
			eJ = Math.max( eJ, Math.abs( g( i, 8 ) - g( i, 11 ) ) );
			eF = Math.max( eF, Math.abs( g( i, 15 ) ), Math.abs( g( i, 16 ) ), Math.abs( g( i, 17 ) ), Math.abs( g( i, 18 ) ), Math.abs( g( i, 19 ) ) );
			eR = Math.max( eR, Math.abs( g( i, 20 ) - Sea.swashRunup( q[ 3 ], water.shoreState.runup.value ) ) );
			if ( g( i, 12 ) > 1e-4 ) carried ++; else left ++;
		} );
		check( badE === 0 && eD < 1e-4 && eS < 3e-4 && eJ < 3e-4 && eF < 3e-4 && carried > 30 && left > 5,
			`the surface shared out between the mesh and the pixels is seaSurface's own at ${ sp.length } places and spacings (5 cm .. 8 km): parcel to ${ ( eD * 1000 ).toFixed( 3 ) } mm, slope to ${ eS.toExponential( 1 ) }, Jacobian to ${ eJ.toExponential( 1 ) }; the mesh carried slope at ${ carried }, none at ${ left }` );
		{
			// what that saves: the trains whose sine and cosine a pixel of the sea still takes, over a view from a boat
			const { WATER_TIERS } = await import( src( 'water/SheetMaterial.js' ) );
			const L = Sea.SEA_WAVES.map( ( w ) => w.length ), eyeH = 2.5, lines = 720, f = lines / 2 / Math.tan( 31 * Math.PI / 180 ), per = [];
			let sorted = true;
			for ( let i = 1; i < L.length; i ++ ) if ( L[ i ] > L[ i - 1 ] ) sorted = false;
			for ( const name of [ 'light', 'balanced', 'high' ] ) {
				const T = WATER_TIERS[ name ], k = Math.max( T.growth - 1, 2 * Math.PI / T.spokes );
				let sum = 0;
				for ( let r = 1; r <= lines / 2; r ++ ) {
					const d = eyeH * f / r, foot = d * d / ( eyeH * f ) + d / f, spacing = Math.max( d * k, 0.2 ), whole = Math.max( 20 * spacing, 4 * foot );
					for ( let i = L.length - 1; i >= 0 && L[ i ] < whole; i -- ) if ( ( 1 - ss( 0.25, 0.9, foot / L[ i ] ) ) * ( 1 - ss( 10, 20, L[ i ] / spacing ) ) > 0 ) sum ++;
				}
				per.push( [ name, sum / ( lines / 2 ) ] );
			}
			check( sorted && per.every( ( q ) => q[ 1 ] < L.length * 0.35 ),
				`the trains are listed longest first; a pixel of the sea took the sine and cosine of all ${ L.length } of them — from a boat (eye 2.5 m up, 720 lines) it now takes those of ${ per.map( ( q ) => q[ 1 ].toFixed( 1 ) + ' (' + q[ 0 ] + ')' ).join( ', ' ) } on average` );
		}
		// (f) a storm's swash climbs the beach, not the island. The run-up rule is the same in the shader and on the
		// processor; and at storm x 2.5 nothing of the swash — no water, no wet sand, no stranded foam — lies above
		// SHORE.runupMax (and its lobes), which is under the first trees (1.35 m: vegetation/IslandFlora.js)
		setSea( 1, 2.5 );
		const high = [];
		for ( let k = 0; k < 22; k ++ ) { const y = - 0.2 + k * 0.1; high.push( [ 3, 360 - y / 0.05, 0, y ] ); }
		let reachS = - 1, traceS = - 1, badF = 0;
		for ( let t = 0; t < 300; t ++ ) {
			water._advance( 0.12 );
			const gs = run( 'swash', high );
			high.forEach( ( q, i ) => {
				const v = [ gs( i, 0 ), gs( i, 3 ), gs( i, 4 ), gs( i, 6 ) ];
				if ( ! v.every( Number.isFinite ) ) badF ++;
				if ( v[ 0 ] > 0.002 ) reachS = Math.max( reachS, q[ 3 ] );
				if ( v[ 1 ] > 0.02 || v[ 2 ] > 0.02 || v[ 3 ] > 0.02 ) traceS = Math.max( traceS, q[ 3 ] );
			} );
		}
		const ampS = Sea.shoreAmplitude( 1, 2.5 ), topS = Sea.swashTop( ampS, 1 ), oldTop = ampS * 2.1 * 2.1 * 1.07 + 0.35, capS = Sea.SHORE.runupMax * 1.07 + 0.06;
		check( badF === 0 && eR < 1e-4 && reachS > 0.1 && Math.max( reachS, traceS ) <= capS && topS >= Math.max( reachS, traceS ) && topS < 1.35 && Sea.swashTop( 0.05, 1 ) > 0.2,
			`a storm's swash climbs the beach, not the island: at storm x 2.5 it runs ${ reachS.toFixed( 2 ) } m up the sand and leaves its trail to ${ traceS.toFixed( 2 ) } m — under the ${ capS.toFixed( 2 ) } m it may reach, and under the first trees (1.35 m); the stand-in covers to ${ topS.toFixed( 2 ) } m (the old rule: ${ oldTop.toFixed( 2 ) } m). Shader = processor to ${ eR.toExponential( 1 ) } m` );
		// (g) the kelp under the waves: the plants' own shader code (SeakelpShaders.js seaOrbit), fed what the page
		// feeds it (WaterSheets.kelpSea), against the processor's copy of the drawn surface — the trains solved back
		// to the parcel that stands over the point. No point of a plant is ever above it.
		const KS = await import( src( 'marine/SeakelpShaders.js' ) );
		const kcode = `
${ KS.KELP_G_WGSL }
@group(0) @binding(0) var<uniform> g: G;
@group(0) @binding(1) var<storage, read> kIn: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> kOut: array<f32>;
fn ss(a: f32, b: f32, x: f32) -> f32 { let t = clamp((x - a) / (b - a), 0., 1.); return t * t * (3. - 2. * t); }
fn engineBaseY(wp: vec3f, vp: vec3f) -> f32 { return vp.y; }
${ KS.KELP_SEA_WGSL }
@compute @workgroup_size(1) fn kelp(@builtin(global_invocation_id) id: vec3u) {
  let q = kIn[id.x];
  let r = seaOrbit(vec3f(q.x, q.y, q.z), vec3f(q.x, q.w, q.z));
  kOut[id.x * 3u] = r.x; kOut[id.x * 3u + 1u] = r.y; kOut[id.x * 3u + 2u] = r.z;
}`;
		const kexec = new WR.WgslExec( new WR.WgslParser().parse( kcode ) );
		const GU = new Float32Array( KS.KELP_UB_FLOATS );
		const kBy = []; let kRoot = 0, kMin = 1e9, kMoved = 0, kOld = 0, kN = 0, kBad = 0, kWorst = '', kUnderBed = 0, kSurf = 1e9, kStretch = 0;
		for ( const [ st, h ] of [ [ 0, 1 ], [ 0.5, 1 ], [ 1, 1 ], [ 1, 2.5 ], [ 0.2, 0.3 ] ] ) {
			setSea( st, h );
			let kHere = 1e9;
			for ( let t = 0; t < 5; t ++ ) {
				for ( let u = 0; u < 9; u ++ ) water._advance( 0.41 );
				const kp = [];
				for ( const depth of [ 4, 7, 11, 16, 23, 32, 48 ] ) for ( const d of [ 0.18, 0.4, 0.8, 1.5, 2.5, 4, 6.5, 10, 15 ] ) {
					if ( d > depth - 0.3 ) continue;
					for ( let n = 0; n < 5; n ++ ) { const a = ( kp.length * 2.399 ) % 6.283, r = 40 + ( kp.length * 13.7 ) % 400; kp.push( [ 3000 + Math.cos( a ) * r, - d, - 2000 + Math.sin( a ) * r, - depth ] ); }
				}
				// (and the holdfasts: points 5 cm over the bed, in every depth)
				for ( const depth of [ 4, 7, 11, 16, 23, 32, 48 ] ) for ( let n = 0; n < 4; n ++ ) { const a = ( kp.length * 2.399 ) % 6.283, r = 40 + ( kp.length * 13.7 ) % 400; kp.push( [ 3000 + Math.cos( a ) * r, 0.05 - depth, - 2000 + Math.sin( a ) * r, - depth ] ); }
				const orbit = ( surf ) => {
					GU.fill( 0 );
					water.kelpSea( GU, 68, KS.KELP_SEA_K );
					// (the open sea alone — which is what _seaAt is the surface of — or with the surf's troughs allowed for as on the page)
					if ( ! surf ) GU[ KS.KELP_UB_FLOATS - 2 ] = 0;
					const kIn = Float32Array.from( kp.flat() ), kOut = new Float32Array( kp.length * 3 );
					kexec.dispatchWorkgroups( 'kelp', [ kp.length, 1, 1 ], { 0: { 0: GU, 1: kIn, 2: kOut } } );
					return kOut;
				};
				const o1 = orbit( false ), o2 = orbit( true ), low = GU[ KS.KELP_UB_FLOATS - 2 ];
				kp.forEach( ( p, i ) => {
					const x = o1[ i * 3 ], y = o1[ i * 3 + 1 ], z = o1[ i * 3 + 2 ], depth = - p[ 3 ];
					if ( ! ( Number.isFinite( x ) && Number.isFinite( y ) && Number.isFinite( z ) && Number.isFinite( o2[ i * 3 + 1 ] ) ) ) { kBad ++; return; }
					// the drawn surface over where the point now is — and over where it grew, which is what the old
					// rule (hold the plant under the STILL water line) was up against
					const clear = water._seaAt( x, z, depth, {} ).h - y;
					kHere = Math.min( kHere, clear );
					if ( clear < kMin ) { kMin = clear; kWorst = `storm ${ st } x ${ h }, ${ depth } m of water, grown ${ - p[ 1 ] } m under`; }
					if ( water._seaAt( p[ 0 ], p[ 2 ], depth, {} ).h - p[ 1 ] < 0 ) kOld ++;
					kMoved = Math.max( kMoved, Math.hypot( x - p[ 0 ], y - p[ 1 ], z - p[ 2 ] ) );
					if ( p[ 1 ] - p[ 3 ] < 0.1 ) kRoot = Math.max( kRoot, Math.hypot( x - p[ 0 ], y - p[ 1 ], z - p[ 2 ] ), Math.hypot( o2[ i * 3 ] - p[ 0 ], o2[ i * 3 + 1 ] - p[ 1 ], o2[ i * 3 + 2 ] - p[ 2 ] ) );
					if ( y < p[ 3 ] - 1e-3 || o2[ i * 3 + 1 ] < p[ 3 ] - 1e-3 ) kUnderBed ++;
					kStretch = Math.max( kStretch, y - p[ 1 ] );
					// with the surf allowed for, a crown in the surf zone stays strictly low clear under the open-sea surface (or rests flat on its bed)
					if ( depth <= 11 && - p[ 1 ] <= 0.4 && low > 0 && o2[ i * 3 + 1 ] > p[ 3 ] + 0.15 ) {
						const c2 = water._seaAt( o2[ i * 3 ], o2[ i * 3 + 2 ], depth, {} ).h - o2[ i * 3 + 1 ];
						kSurf = Math.min( kSurf, c2 / low );
					}
					kN ++;
				} );
			}
			kBy.push( kHere.toFixed( 2 ) );
		}
		check( kBad === 0 && kMin > 0 && kMoved > 1 && kOld > 0 && kUnderBed === 0 && kSurf > 0.9 && kRoot < 0.05 && kStretch < 0.002,
