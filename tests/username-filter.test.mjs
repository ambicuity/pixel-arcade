// Made By Ritesh Rana, contact@riteshrana.engineer
import test from 'node:test';
import assert from 'node:assert/strict';
import { isOffensiveName } from '../web/username-filter.mjs';

const BLOCKED = [
  // plain, any case
  'fuck', 'FUCK', 'FuCkEr', 'shithead', 'bitch', 'xXcuntXx', 'whore99', 'faggot', 'nigger', 'nigga',
  // separators and repeated letters
  'f_u_c_k', 'f-u-c-k', 'fuuuuck', 'shiiit', 'b_i_t_c_h', 'niiigger', 'fagggot', 'shit_happens', 'bullshit',
  // digit substitutions
  'fvck', 'sh1t', '5hit', 'b1tch', 'n1gger', 'fu_ck_123', 'phuck',
  // short words only blocked as whole words
  'ass', 'ass_hat', 'my-ass', 'dick', 'd1ck', 'dick123', 'cock', 'cum', 'tits', 'sex', 'anal', 'porn_king',
  // hate and harassment
  'hitler', 'nazi', 'kys', 'kill_yourself', 'rapist', 'retard'
];

const ALLOWED = [
  'pixel_ace', 'Scunthorpe', 'classic', 'assassin', 'passport', 'bass_player', 'glass',
  'cockpit', 'peacock', 'Hancock', 'Dickens', 'grape', 'therapist', 'drape',
  'Sussex', 'essex', 'cumulus', 'document', 'title', 'button', 'analyst', 'Matthew',
  'shiitake_fan', 'Penistone', 'skyscraper', 'Nazareth', 'snakeFan_7', 'BeeKeeper',
  'Nigerian', 'shenanigans', 'Yoshito', 'Ishita', 'Atwater', 'sweetwater', 'snigger', 'fagottino', 'Shiite'
];

test('blocks offensive usernames, including common disguises', () => {
  for (const name of BLOCKED) assert.equal(isOffensiveName(name), true, `${name} should be blocked`);
});

test('allows ordinary names that contain offensive letter sequences', () => {
  for (const name of ALLOWED) assert.equal(isOffensiveName(name), false, `${name} should be allowed`);
});

test('treats non-strings as not offensive (format validation happens elsewhere)', () => {
  assert.equal(isOffensiveName(undefined), false);
  assert.equal(isOffensiveName(42), false);
});
