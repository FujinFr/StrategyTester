// Cross-field class-validator decorators, shared by every DTO.
import type { ValidationArguments } from 'class-validator';
import { registerDecorator } from 'class-validator';

/** The decorated number must be strictly greater than the sibling property `other`. */
export function IsGreaterThan(other: string) {
  return (target: object, propertyName: string) =>
    registerDecorator({
      name: 'isGreaterThan',
      target: target.constructor,
      propertyName,
      constraints: [other],
      options: { message: `${propertyName} must be greater than ${other}` },
      validator: {
        validate(value: unknown, args: ValidationArguments) {
          const otherValue = (args.object as Record<string, unknown>)[other];
          return typeof value === 'number' && typeof otherValue === 'number' && value > otherValue;
        },
      },
    });
}
