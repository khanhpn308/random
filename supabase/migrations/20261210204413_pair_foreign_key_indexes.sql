-- Cover both composite gender/event foreign keys for pairs.
create index pairs_male_fk_idx on private.pairs(event_id,male_id,male_gender);
create index pairs_female_fk_idx on private.pairs(event_id,female_id,female_gender);
