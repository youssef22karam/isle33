// TriStats.js — the data behind the HUD's triangle panel (Hud.setTriPanel).
//
// Triangle counts are MEASURED, from what was actually drawn last frame:
//   - MeshRenderer.stats.mainBy / shadowBy — per-mesh counts keyed by mesh name, split into
//     main passes and shadow (depth) passes (engine/render/MeshRenderer.js).
//   - Marine.frameBreakdown — the marine module's own per-category counts (it draws itself
//     inside the opaque pass, so its triangles are not in the renderer's numbers).
//
// COST is an ESTIMATE. This build has no live per-producer GPU timings: core/Profiler.js is
// never instantiated and Bench timings only run offline, and per-producer GPU time cannot be
// had without per-draw queries. So each producer's cost is modelled as
//     cost = triangles × per-class shader weight      (fullscreen rows: pixels × weight)
// with 1.0 = the standard lit material. Weights (relative fragment cost per triangle):
// sea sheet 6.0 (22 Gerstner trains + the shore stack re-evaluated per pixel), fresh sheets
// 3.0 (same family, calmer), kelp leaves 1.2–2.2 (waving, alpha-tested), land flora and grass 0.5
// (the watercolour material: untextured, opaque, three flat washes, 5-tap shadows), terrain 1.0, freshwater growth ~1.0, shadow
// depth pass 0.35 (depth-only shader). The panel marks every cost figure with "~".

const FLORA_SPECIES = { palm: 'Palm', tf: 'Tree fern', bl: 'Broadleaf', ban: 'Banana', mg: 'Mangrove', cyp: 'Cypress', snag: 'Dead snag', shrub: 'Shrub', fern: 'Fern', sedge: 'Sedge', reed: 'Reed', lily: 'Lily pads' };
const FLORA_PROPS = { calamites: 'Calamites', knees: 'Cypress knees', log: 'Fallen logs', boulder: 'Boulders', coconut: 'Coconuts' };
const FW_PLANTS = { kelpNear: [ 'Lake kelp · near', 1.1 ], kelpFar: [ 'Lake kelp · far', 1.0 ], ribbonNear: [ 'Ribbon weed · near', 1.1 ], ribbonFar: [ 'Ribbon weed · far', 1.0 ], lily: [ 'Lily pads', 1.0 ], reed: [ 'Reeds', 1.0 ], tuftBroad: [ 'Weed tufts · broad', 1.0 ], tuftFine: [ 'Weed tufts · fine', 1.0 ], tuftMoss: [ 'Moss tufts', 1.0 ] };
const FW_PROPS = { pebbleNear: [ 'Pebbles · near', 0.8 ], pebbleFar: [ 'Pebbles · far', 0.8 ], shell: [ 'Shells', 0.8 ], log: [ 'Sunken logs', 0.9 ], snag: [ 'Snags', 0.9 ] };
const MARINE_W = { 'Seabed terrain': 1.1, 'Kelp · near leaves': 2.2, 'Kelp · mid leaves': 1.8, 'Kelp · far leaves': 1.2, 'Kelp · imposters': 0.3, 'Small weeds': 1.2, 'Corals': 1.1, 'Coral tubes': 1.1, 'Sponges': 1.0, 'Boulders': 0.9, 'Rocks · small': 0.9, 'Rocks · large': 0.9, 'Pebbles': 0.7, 'Monuments': 0.9, 'Shipwreck': 0.9, 'Manta rays': 0.8, 'Fish schools': 0.8, 'Glints': 0.2 };

const GROUP_ORDER = [ 'Terrain', 'Water', 'Grass', 'Land flora', 'Land props', 'Freshwater growth', 'Freshwater bed props', 'Marine', 'Boat', 'FX & other', 'Fullscreen', 'Shadow pass' ];

function floraRow( key ) {

	const stem = key.replace( /\d+$/, '' );
	let band = null, sp = stem;
	for ( const [ sfx, label ] of [ [ 'Near', 'near' ], [ 'Mid', 'mid' ], [ 'Far', 'far' ] ] ) {

		if ( stem.endsWith( sfx ) ) { band = label; sp = stem.slice( 0, - sfx.length ); break; }

	}

	if ( FLORA_PROPS[ sp ] ) return { group: 'Land props', row: FLORA_PROPS[ sp ], w: 0.5 };
	const label = FLORA_SPECIES[ sp ];
	if ( ! label ) return null;
	return { group: 'Land flora', row: label + ( band ? ' · ' + band : '' ), w: 0.5 };

}

function freshRow( key ) {

	if ( FW_PLANTS[ key ] ) return { group: 'Freshwater growth', row: FW_PLANTS[ key ][ 0 ], w: FW_PLANTS[ key ][ 1 ] };
	if ( FW_PROPS[ key ] ) return { group: 'Freshwater bed props', row: FW_PROPS[ key ][ 0 ], w: FW_PROPS[ key ][ 1 ] };
	if ( /^rock\d+$/.test( key ) ) return { group: 'Freshwater bed props', row: 'Bed rocks · near', w: 0.9 };
	if ( /^rock\d+Far$/.test( key ) ) return { group: 'Freshwater bed props', row: 'Bed rocks · far', w: 0.9 };
	if ( /^stone\d+$/.test( key ) ) return { group: 'Freshwater bed props', row: 'Stones', w: 0.8 };
	return null;

}

// mesh name (as the renderer recorded it) -> { group, row, w } | null
function classify( name ) {

	if ( name === 'Terrain' ) return { group: 'Terrain', row: 'Ground (CDLOD)', w: 1.0 };
	if ( name.startsWith( 'Full island horizon' ) ) return { group: 'Terrain', row: 'Horizon islands', w: 0.7 };
	if ( name === 'SeaSheet' ) return { group: 'Water', row: 'Sea sheet', w: 6.0 };
	if ( name === 'FreshSheets' ) return { group: 'Water', row: 'Freshwater sheets', w: 3.0 };
	if ( name === 'grassCoverNear' ) return { group: 'Grass', row: 'Near tufts', w: 0.5 };
	if ( name === 'grassCoverFar' ) return { group: 'Grass', row: 'Far tufts', w: 0.5 };
	if ( name.startsWith( 'flora ' ) ) return floraRow( name.slice( 6 ) );
	if ( name.startsWith( 'freshwater ' ) ) return freshRow( name.slice( 11 ) );
	if ( name.startsWith( 'boat-' ) || name === 'LobsterBoat' ) return { group: 'Boat', row: 'Boat', w: 1.0 };
	if ( name === '(hull mask)' ) return { group: 'Boat', row: 'Hull mask', w: 0.5 };
	if ( name === 'AirMotes' ) return { group: 'FX & other', row: 'Air motes', w: 0.3 };
	return null;

}

export function buildTriSnapshot( app ) {

	const stats = app.renderer.stats;
	const marine = app.marine;
	const groups = new Map(); // name -> { name, tris, cost, rows: Map }
	const groupOf = ( name ) => {

		let g = groups.get( name );
		if ( ! g ) { g = { name, tris: 0, cost: 0, rows: new Map() }; groups.set( name, g ); }
		return g;

	};
	const addRow = ( group, row, tris, cost ) => {

		if ( tris !== null && tris <= 0 ) return;
		const g = groupOf( group );
		const r = g.rows.get( row ) || { name: row, group, tris: tris === null ? null : 0, cost: 0 };
		if ( tris !== null ) { r.tris += tris; g.tris += tris; }
		r.cost += cost;
		g.cost += cost;
		g.rows.set( row, r );

	};

	for ( const [ name, cell ] of stats.mainBy ) {

		const c = classify( name ) || { group: 'FX & other', row: name.startsWith( '(' ) ? 'Unnamed meshes' : name, w: 0.8 };
		addRow( c.group, c.row, cell.t, cell.t * c.w );

	}

	if ( marine && marine.frameBreakdown ) {

		let categorised = 0;
		for ( const cat of Object.keys( marine.frameBreakdown ) ) {

			const tris = marine.frameBreakdown[ cat ];
			categorised += tris;
			addRow( 'Marine', cat, tris, tris * ( MARINE_W[ cat ] ?? 1.0 ) );

		}

		// safety net: any marine triangles a category missed still land in the panel,
		// so the rows always sum to the header total
		const rest = ( marine.frameTris || 0 ) - categorised;
		if ( rest > 0 ) addRow( 'Marine', 'Other (uncategorised)', rest, rest * 1.0 );

	}

	// fullscreen passes draw no triangles; their cost is estimated from the frame's pixel count
	const px = ( app.engine.width || 0 ) * ( app.engine.height || 0 );
	if ( px > 0 ) {

		addRow( 'Fullscreen', 'Sky & clouds', null, px * 0.22 );
		addRow( 'Fullscreen', 'Present & copies', null, px * 0.08 );

	}

	if ( stats.shadowTris > 0 ) addRow( 'Shadow pass', 'Shadow cascades', stats.shadowTris, stats.shadowTris * 0.35 );

	// totals, shares, top-3 highlight
	let totalCost = 0;
	const allRows = [];
	for ( const g of groups.values() ) {

		totalCost += g.cost;
		for ( const r of g.rows.values() ) allRows.push( r );

	}

	allRows.sort( ( a, b ) => b.cost - a.cost );
	const hot = new Set( allRows.slice( 0, 3 ) );
	const heaviest = allRows[ 0 ] || null;
	const pct = ( v ) => totalCost > 0 ? Math.round( v / totalCost * 100 ) : 0;

	const out = [];
	for ( const name of GROUP_ORDER ) {

		const g = groups.get( name );
		if ( ! g ) continue;
		const rows = [ ...g.rows.values() ]
			.sort( ( a, b ) => b.cost - a.cost )
			.map( ( r ) => ( { name: r.name, tris: r.tris, cost: r.cost, share: pct( r.cost ), hot: hot.has( r ) } ) );
		out.push( { name, tris: g.tris, cost: g.cost, share: pct( g.cost ), rows } );

	}

	return {
		total: stats.mainTris + ( marine ? marine.frameTris : 0 ),
		draws: stats.mainDraws + ( marine ? marine.drawCalls : 0 ),
		shadowTris: stats.shadowTris,
		fps: app.hud ? app.hud.fpsNow || 0 : 0,
		ms: app.hud ? app.hud.msNow || 0 : 0,
		heaviestName: heaviest ? heaviest.group + ' · ' + heaviest.name : '—',
		heaviestShare: heaviest ? pct( heaviest.cost ) : 0,
		groups: out,
	};

}
