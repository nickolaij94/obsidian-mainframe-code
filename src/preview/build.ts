import { buildSortPreview, type SortPreviewModel } from '../sort/model';
import type { PreviewBlock } from './blocks';
import { buildPreview, type PreviewModel } from './model';

/** What a preview panel shows: a COBOL record layout, or a JCL SORT run. */
export type PanelModel = PreviewModel | SortPreviewModel;

export const isSortModel = (m: PanelModel): m is SortPreviewModel => 'kind' in m && m.kind === 'sort';

/** The panel model for a preview block, whichever its language. */
export function modelFor(block: PreviewBlock): PanelModel {
	if (block.lang === 'jcl') return buildSortPreview({ code: block.code, inputs: block.inputs ?? [] });
	return buildPreview({
		code: block.code,
		format: block.lang === 'cobol-free' ? 'free' : 'fixed',
		names: block.names,
		sample: block.sample?.text,
		extraSample: block.extraSample,
	});
}
