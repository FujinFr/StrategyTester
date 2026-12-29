// The @Prop guard itself: a check that cannot see the fields of a sub-document would pass for the wrong reason.
import { Schema } from 'mongoose';
import { findMissingPropDescriptions } from '../utils/mongoose-descriptions';

describe('findMissingPropDescriptions', () => {
  it('is empty when every field is described (_id and __v are Mongoose\'s own)', () => {
    const schema = new Schema({ a: { type: String, description: 'a' } });
    expect(findMissingPropDescriptions('S', schema)).toEqual([]);
  });

  it('lists a field without description or with a blank one', () => {
    const schema = new Schema({ a: { type: String }, b: { type: String, description: '  ' }, c: { type: String, description: 'c' } });
    expect(findMissingPropDescriptions('S', schema)).toEqual(['S.a', 'S.b']);
  });

  it('goes into a sub-document schema and an array of sub-documents', () => {
    const child = new Schema({ x: { type: Number }, y: { type: Number, description: 'y' } });
    const schema = new Schema({
      single: { type: child, description: 's' },
      many: { type: [child], description: 'm' },
    });
    expect(findMissingPropDescriptions('S', schema)).toEqual(['S.single.x', 'S.many.x']);
  });

  it('reports the sub-document field itself when it has no description', () => {
    const child = new Schema({ x: { type: Number, description: 'x' } });
    const schema = new Schema({ single: { type: child } });
    expect(findMissingPropDescriptions('S', schema)).toEqual(['S.single']);
  });
});
