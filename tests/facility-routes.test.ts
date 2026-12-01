import test from "node:test";
import assert from "node:assert/strict";
import { demoFacilities } from "../src/data/demo/facilities";
import { openDatabase,migrate,writeRecord } from "../src/data/sqlite/database";
import { SqliteDataCenterRepository } from "../src/data/sqlite/repository";
import { DemoDataCenterRepository } from "../src/data/demo/repository";
import { presentFacility,knownText } from "../src/domain/facility-presentation";
import { baseFacilityPath } from "../src/domain/facility-path";
import { detailHref } from "../src/domain/detail-navigation";

test("country/name routes are unique, resolvable and stable across reimports",async()=>{
 const db=openDatabase(":memory:");migrate(db);
 try {
  const first={...demoFacilities[0],id:"route-a",sourceId:"a",name:"London & West",countryCode:"GB",country:"United Kingdom"};
  const second={...first,id:"route-b",sourceId:"b"};
  for(const record of [first,second])writeRecord(db,"test",record);
  const repo=new SqliteDataCenterRepository(db,true);
  assert.equal((await repo.getById(first.id))?.detailPath,"/united-kingdom/london-and-west");
  assert.equal((await repo.getById(second.id))?.detailPath,"/united-kingdom/london-and-west-2");
  assert.equal((await repo.getByPath("/united-kingdom/london-and-west-2"))?.id,second.id);
  assert.equal(await repo.getByPath("/germany/london-and-west"),null);
  writeRecord(db,"test",{...first,name:"Renamed facility"});migrate(db);
  assert.equal((await repo.getById(first.id))?.detailPath,"/united-kingdom/london-and-west");
  assert.equal((await repo.getByPath("/united-kingdom/london-and-west"))?.name,"Renamed facility");
  const list=await repo.list();assert.ok(list.items.every(item=>item.detailPath));
  const url=new URL(detailHref(list.items[0],"countryCode=GB&page=2"),"https://example.com");
  assert.equal(url.pathname,list.items[0].detailPath);
  assert.ok(url.searchParams.get("return")?.includes("page=2"));
  assert.equal(db.prepare("SELECT count(*) n FROM facility_routes").get()!.n,2);
 }finally{db.close();}
});
test("placeholders are hidden without erasing actual names or mutating source records",async()=>{
 const record={...demoFacilities[0],city:"tbc",address:"tbc Colombia",operator:"TBD"};
 const display=presentFacility(record);
 assert.equal(display.city,null);assert.equal(display.address,null);assert.equal(display.operator,null);
 assert.equal(record.city,"tbc");assert.equal(knownText("TBC Telecom"),"TBC Telecom");
 assert.equal(knownText("N/A"),null);assert.equal(knownText("To be confirmed"),null);
 const repo=new DemoDataCenterRepository([record]);
 assert.deepEqual((await repo.getFilterOptions()).cities,[]);
 assert.equal((await repo.getById(record.id))?.city,null);
 assert.equal((await repo.getByPath((await repo.getById(record.id))!.detailPath!))?.id,record.id);
 assert.equal(baseFacilityPath({...record,name:"Équinix / Paris",country:"France",countryCode:"FR"}),"/france/equinix-paris");
});
test("phone numbers are never presented as cities or appended to addresses",()=>{
 const show=(city:string|null,address:string)=>{const {city:c,address:a}=presentFacility({...demoFacilities[0],city,address});return [c,a];};
 assert.deepEqual(show("+81-3-3500-8111","Slough United Kingdom +81-3-3500-8111"),[null,"Slough United Kingdom"]);
 assert.deepEqual(show("800-935-6966","SL1 4PF Slough United Kingdom 800-935-6966"),[null,"SL1 4PF Slough United Kingdom"]);
 assert.deepEqual(show("+(41)526302800","London UK +(41)526302800"),[null,"London UK"]);
 assert.deepEqual(show("London","N1 6BY London UK 01438 532 300"),["London","N1 6BY London UK"]);
 assert.deepEqual(show("London","N/A CR7 6JD London United Kingdom"),["London",null]);
 assert.deepEqual(show("Bristol","to be added Bristol United Kingdom"),["Bristol",null]);
 assert.deepEqual(show("Leeds","North Street LS7 2AA Leeds United Kingdom"),["Leeds","North Street LS7 2AA Leeds United Kingdom"]);
 assert.equal(knownText("Unclaimed"),null);
});
test("UK records with coordinates abroad stay public without a pin",async()=>{
 const gb={...demoFacilities[0],countryCode:"GB",country:"United Kingdom"};
 const db=openDatabase(":memory:");migrate(db);
 try {
  writeRecord(db,"test",{...gb,id:"abroad",sourceId:"abroad",latitude:33.4484,longitude:-112.074});
  writeRecord(db,"test",{...gb,id:"orkney",sourceId:"orkney",latitude:58.9619898,longitude:-3.3});
  const repo=new SqliteDataCenterRepository(db,true);
  assert.equal((await repo.list({mappedOnly:true})).total,2);
  const map=await repo.getMapFeatures({mappedOnly:true});
  assert.deepEqual(map.features.map(f=>f.id),["orkney"]);assert.equal(map.missingCoordinatesCount,1);
  const abroad=await repo.getById("abroad");
  assert.equal(abroad?.latitude,null);assert.equal(abroad?.locationWithheld,true);
  assert.equal((await repo.getById("orkney"))?.locationWithheld,undefined);
 }finally{db.close();}
});
test("reviewed corrections replace or hide known bad imported addresses",()=>{
 const address=(id:string,imported:string)=>presentFacility({...demoFacilities[0],id,address:imported}).address;
 assert.match(address("dc-4765091354165f2b4d5f2fdf7a67e116","665 Ajax Ave SL1 Slough UK")!,/^670 Ajax Avenue/);
 assert.equal(address("dc-786bd6ea14ac8944725ee620f67e2a4f","Back Rd KW16 3AW Orkney UK"),null);
 assert.equal(address("dc-unlisted","665 Ajax Ave SL1 Slough UK"),"665 Ajax Ave SL1 Slough UK");
});
