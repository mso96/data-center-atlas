/** Records hidden after review (see research/uk-curation.json) stay stored but are never public. */
export const notHidden = "id NOT IN (SELECT facility_id FROM facility_hidden)";
