import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";

import { screen } from "__support__/ui";
import { renderWithSdkQuestionContext } from "embedding-sdk-bundle/components/private/SdkQuestion/test-utils";
import { createRequiredFilterFixture } from "metabase/querying/required-filter/test-utils";
import { checkNotNull } from "metabase/utils/types";
import * as Lib from "metabase-lib";
import Question from "metabase-lib/v1/Question";
import { createMockCard } from "metabase-types/api/mocks";

import { Filter } from "./Filter";
import { FilterBadgeList } from "./FilterBadgeList";

const REQUIRED_FILTER_LABEL = "Created At is in the previous 30 days";
const REMOVABLE_FILTER_LABEL = "Total is greater than 10";

function createQuestionWithLockedAndRemovableFilters() {
  const { metadata, defaultedQuery } = createRequiredFilterFixture({
    default_segment_id: null,
  });
  const total = checkNotNull(
    Lib.filterableColumns(defaultedQuery, 0).find(
      (column) => Lib.displayInfo(defaultedQuery, 0, column).name === "TOTAL",
    ),
  );
  const withBothFilters = Lib.filter(
    defaultedQuery,
    0,
    Lib.numberFilterClause({
      operator: ">",
      column: total,
      values: [10],
    }),
  );

  return new Question(
    createMockCard({
      id: undefined,
      dataset_query: Lib.toJsQuery(withBothFilters),
    }),
    metadata,
  );
}

interface SetupOpts {
  ui: ReactElement;
}

function setup({ ui }: SetupOpts) {
  const question = createQuestionWithLockedAndRemovableFilters();
  const updateQuestion = jest.fn<Promise<void>, [Question, { run?: boolean }?]>(
    async () => undefined,
  );

  renderWithSdkQuestionContext(ui, {
    context: {
      question,
      originalId: "new",
      updateQuestion,
      updateAndNormalizeQuestion: updateQuestion,
    },
  });

  return { updateQuestion };
}

describe("SDK Filter required filter locking", () => {
  it.each<{
    name: string;
    ui: ReactElement;
  }>([
    {
      name: "DropdownFilterBadgeList (InteractiveQuestion.Filter)",
      ui: <Filter />,
    },
    {
      name: "FilterBadgeList",
      ui: (
        <FilterBadgeList
          onRemoveItem={(item) => {
            item.onRemoveFilter();
          }}
        />
      ),
    },
  ])(
    "$name hides the remove button on the locked required filter and only removes the removable filter",
    async ({ ui }) => {
      const { updateQuestion } = setup({ ui });

      expect(screen.getByText(REQUIRED_FILTER_LABEL)).toBeInTheDocument();
      expect(screen.getByText(REMOVABLE_FILTER_LABEL)).toBeInTheDocument();

      expect(screen.getAllByTestId("badge-remove-button")).toHaveLength(1);
      expect(
        screen.queryByRole("button", {
          name: `Remove ${REQUIRED_FILTER_LABEL}`,
        }),
      ).not.toBeInTheDocument();

      const removeRemovableButton = screen.getByRole("button", {
        name: `Remove ${REMOVABLE_FILTER_LABEL}`,
      });
      await userEvent.click(removeRemovableButton);

      expect(updateQuestion).toHaveBeenCalledTimes(1);
      const [updatedQuestion, options] = updateQuestion.mock.calls[0];
      expect(options).toEqual({ run: true });
      const remainingFilters = Lib.filters(updatedQuestion.query(), 0);
      expect(remainingFilters).toHaveLength(1);
      expect(
        Lib.displayInfo(updatedQuestion.query(), 0, remainingFilters[0])
          .displayName,
      ).toBe(REQUIRED_FILTER_LABEL);
    },
  );
});
