import test from 'node:test';
import assert from 'node:assert/strict';
import {validateName,parseCsv,csvCandidates,pasteCandidates,buildPreview,ruleConflict,csvCell,historyCsv,counts,normalizeAvatarCrop} from '../admin-utils.js';
test('BOM/CRLF, comma and escaped quotes',()=>assert.deepEqual(parseCsv('\uFEFFdisplay_name,gender\r\n"Nguyen, An",male\r\n"Nữ ""A""",female\r\n'),[['display_name','gender'],['Nguyen, An','male'],['Nữ "A"','female']]));
test('quoted newline retained',()=>assert.equal(parseCsv('"A\nB",male')[0][0],'A\nB'));
test('malformed quotes/header rejected',()=>{assert.throws(()=>parseCsv('"abc,male'));assert.throws(()=>parseCsv('"x"x,male'));assert.throws(()=>csvCandidates('name,gender\nA,male'));});
test('preview validation and duplicate names distinct IDs',()=>{let n=0;const p=buildPreview(csvCandidates('display_name,gender\nA,male\nA,male\nB,x\n,female\nC,female,extra'),[],()=>String(++n));assert.equal(p.rows.length,2);assert.equal(p.errors.length,3);assert.equal(p.warnings.length,1);assert.notEqual(p.rows[0].id,p.rows[1].id);});
test('length, blank, control and batch validation',()=>{assert.throws(()=>validateName('a'.repeat(81)));assert.throws(()=>validateName(' '));assert.throws(()=>validateName('A\nB'));assert.throws(()=>buildPreview(Array(501).fill({name:'A',gender:'male',shape:true})));assert.equal(pasteCandidates('A\n\nB\n','male').length,3);});
test('active rule conflict excludes itself and disabled rules',()=>{const rules=[{id:'a',male_id:'m',female_id:'f',enabled:true}];assert.equal(ruleConflict(rules,'b','m','x'),true);assert.equal(ruleConflict(rules,'a','m','f'),false);assert.equal(ruleConflict(rules,'b','m','f',false),false);});
test('CSV formula injection and history export',()=>{assert.ok(csvCell(' =1+1').startsWith("\"'"));assert.ok(csvCell('@SUM(1)').startsWith("\"'"));assert.ok(historyCsv([{number:1,male:{name:'=HYPERLINK("x")'},female:{name:'Nữ'},confirmedAt:'2026-12-11'}]).includes("\"'="));});
test('pool counts exclude withdrawn',()=>assert.equal(counts({snapshot:{eventStatus:'draft'},participants:[{gender:'male',status:'available'},{gender:'female',status:'withdrawn'}]}).remaining,1));

test('avatar crop values are clamped to supported ranges',()=>{
 assert.deepEqual(normalizeAvatarCrop({scale:4,offsetX:-80,offsetY:72}),{scale:3,offsetX:-50,offsetY:50});
 assert.deepEqual(normalizeAvatarCrop({scale:NaN,offsetX:Infinity,offsetY:-Infinity}),{scale:1,offsetX:0,offsetY:0});
});
