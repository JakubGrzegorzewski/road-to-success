import { computed, defineComponent, h, type PropType, type VNode } from 'vue'
import { parseReportText, type TextRun } from '@/scripts/pdf/reportText'

function runs(list: TextRun[]): (VNode | string)[] {
    return list.map((r) => {
        if (r.link) return h('a', { href: r.link, target: '_blank', rel: 'noopener noreferrer' }, r.text)
        if (r.emphasis) return h('em', { class: 'emphasis' }, r.text)
        if (r.bold) return h('strong', r.text)
        return r.text
    })
}

/**
 * A report text (or a task's content as the heading of its part) as in the report PDF: one
 * paragraph per line, "- " lists, **bold**, *emphasis* and links. See scripts/pdf/reportText.ts.
 */
export default defineComponent({
    name: 'ReportText',
    props: {
        text: { type: String, required: true },
        /** Render as the task heading (h3) instead of paragraphs. */
        heading: { type: Boolean as PropType<boolean>, default: false },
    },
    setup(props) {
        const blocks = computed(() => parseReportText(props.text))
        return () =>
            blocks.value.map((block) =>
                block.kind === 'paragraph'
                    ? h(props.heading ? 'h3' : 'p', { class: props.heading ? 'report-heading' : 'report-paragraph' }, runs(block.runs))
                    : h(
                          'ul',
                          { class: props.heading ? 'report-heading report-list' : 'report-list' },
                          block.items.map((item) => h('li', runs(item))),
                      ),
            )
    },
})
